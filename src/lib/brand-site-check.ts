import { prisma } from "@/lib/prisma";
import { normalizeDomain } from "@/lib/domain-brand";
import { rateLimit } from "@/lib/rate-limit";
import {
  ensureBrandVerifyToken,
  fetchBrandHomepage,
  htmlContainsVerifyToken,
  isBrandDomainVerified,
  markBrandDomainVerified,
  verificationMetaTag,
  verificationSnippet,
} from "@/lib/domain-verify";

const HOUR = 3600_000;

type Brand = {
  id: number;
  member_id: number;
  url: string;
  domain: string;
  domain_verified_at: Date | null;
  in_vnoc: boolean | null;
  vnoc_id: number | null;
};

/** acme.toplocalvip.com → ["toplocalvip.com"]. Never a bare ending like "com". */
export function parentDomains(domain: string): string[] {
  const labels = normalizeDomain(domain).split(".").filter(Boolean);
  const parents: string[] = [];
  for (let i = 1; i <= labels.length - 2; i++) parents.push(labels.slice(i).join("."));
  return parents;
}

/**
 * Someone who proved they own toplocalvip.com also controls
 * acme.toplocalvip.com, so an agency doesn't repeat the check per client.
 * The parent has to be the same member's brand and really checked: brands from
 * before the check existed are stamped with the date they were added.
 */
export async function siteCoveredByParent(memberId: number, domain: string): Promise<boolean> {
  const parents = parentDomains(domain);
  if (parents.length === 0) return false;
  const rows = await prisma.member_urls.findMany({
    where: {
      member_id: memberId,
      domain: { in: parents.flatMap((p) => [p, `www.${p}`]) },
      domain_verified_at: { not: null },
    },
    select: { domain_verified_at: true, date_added: true },
  });
  return rows.some(
    (r) => r.domain_verified_at && r.domain_verified_at.getTime() - r.date_added.getTime() > 2000,
  );
}

export type SiteCheck = {
  verified: boolean;
  token: string;
  snippet: string;
  meta: string;
  domain: string;
  url: string;
};

export async function siteCheckInfo(brand: Brand): Promise<SiteCheck> {
  const token = await ensureBrandVerifyToken(brand.id);
  return {
    verified: isBrandDomainVerified(brand),
    token,
    snippet: verificationSnippet(token),
    meta: verificationMetaTag(token),
    domain: brand.domain,
    url: brand.url,
  };
}

/** Look for the snippet on the brand's homepage and record the result. */
export async function runSiteCheck(
  brand: Brand,
): Promise<SiteCheck & { error?: string; httpStatus: number }> {
  const info = await siteCheckInfo(brand);
  if (info.verified) return { ...info, httpStatus: 200 };

  if (await siteCoveredByParent(brand.member_id, brand.domain)) {
    await markBrandDomainVerified(brand.id);
    return { ...info, verified: true, httpStatus: 200 };
  }

  if (!rateLimit(`domain-verify:${brand.id}`, 10, HOUR)) {
    return {
      ...info,
      error: "Too many verification attempts. Try again in a bit.",
      httpStatus: 429,
    };
  }

  const page = await fetchBrandHomepage(brand.url);
  if (!page.ok) {
    return {
      ...info,
      error: page.hostMismatch
        ? "Your site redirected to a different domain. Host the snippet on the same website you added."
        : "We couldn't load your homepage. Check the URL and try again.",
      httpStatus: 400,
    };
  }
  if (!htmlContainsVerifyToken(page.html, info.token)) {
    return {
      ...info,
      error:
        "We didn't find the snippet on your homepage yet. Paste it in the <head>, publish the page, then click Verify.",
      httpStatus: 400,
    };
  }

  await markBrandDomainVerified(brand.id);
  return { ...info, verified: true, httpStatus: 200 };
}
