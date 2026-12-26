import { prisma } from "@/lib/prisma";
import { getBrandEntitlement } from "@/lib/member-subscription";
import {
  DOMAIN_UNVERIFIED_CODE,
  DOMAIN_UNVERIFIED_MESSAGE,
  isBrandDomainVerified,
} from "@/lib/domain-verify";
import {
  DomainError,
  ROOT_DOMAIN,
  type DomainStatus,
  claimIsHeld,
  cleanDomain,
  domainVariants,
  forgetHost,
  vercelAddDomain,
  vercelDomainStatus,
  vercelProjectId,
  vercelRemoveDomain,
} from "@/lib/brand-domains";

/**
 * A brand's own address (refer.theirsite.com). Used by the dashboard and the
 * public API, which check that the caller owns the brand first.
 */

export type CustomDomain = { domain: string | null; status: DomainStatus | null };

export type ConnectResult =
  | { ok: true; domain: string; status: DomainStatus }
  | { ok: false; httpStatus: number; error: string; code?: string };

/** The brand's custom domain row managed by this app (legacy rows are left alone). */
function currentRow(brandId: number) {
  return prisma.brand_whitelabel.findFirst({
    where: { url_id: brandId, domain: { not: null } },
    orderBy: { id: "desc" },
    select: { id: true, domain: true, vercel_identifier: true },
  });
}

export async function getCustomDomain(brandId: number): Promise<CustomDomain> {
  const row = await currentRow(brandId);
  const status = row?.domain ? await vercelDomainStatus(row.domain) : null;
  return { domain: row?.domain ?? null, status };
}

export async function connectCustomDomain(opts: {
  brandId: number;
  memberId: number;
  domain: unknown;
}): Promise<ConnectResult> {
  const { brandId, memberId } = opts;

  const entitlement = await getBrandEntitlement(brandId, { applyAdminBypass: false });
  if (!entitlement?.hideBranding) {
    return {
      ok: false,
      httpStatus: 403,
      error: "Publish this brand to use your own domain.",
      code: "REQUIRES_SUBSCRIPTION",
    };
  }
  const brand = await prisma.member_urls.findUnique({
    where: { id: brandId },
    select: { domain_verified_at: true, in_vnoc: true, vnoc_id: true },
  });
  if (!brand || !isBrandDomainVerified(brand)) {
    return {
      ok: false,
      httpStatus: 403,
      error: DOMAIN_UNVERIFIED_MESSAGE,
      code: DOMAIN_UNVERIFIED_CODE,
    };
  }

  const domain = cleanDomain(typeof opts.domain === "string" ? opts.domain : "");
  if (!domain) {
    return { ok: false, httpStatus: 400, error: "Enter a domain like refer.yoursite.com." };
  }
  if (domain === ROOT_DOMAIN || domain.endsWith(`.${ROOT_DOMAIN}`)) {
    return {
      ok: false,
      httpStatus: 400,
      error: "For a referrals.com address, use the subdomain box in the dashboard.",
    };
  }

  // Another brand only keeps the address once it is live there (its DNS points
  // at us), or for a few days while it's being set up. Stale claims are
  // released so the real owner can connect it.
  const claims = await prisma.brand_whitelabel.findMany({
    where: { domain: { in: [domain, ...domainVariants(domain)] }, url_id: { not: brandId } },
    select: { id: true, domain: true, vercel_identifier: true },
  });
  for (const claim of claims) {
    if (!claim.domain || (await claimIsHeld({ domain: claim.domain, vercel_identifier: claim.vercel_identifier }))) {
      return {
        ok: false,
        httpStatus: 409,
        error: "That domain is already connected to another brand. If it's yours, contact support.",
      };
    }
  }
  for (const claim of claims) {
    if (claim.domain) await vercelRemoveDomain(claim.domain);
    await prisma.brand_whitelabel.update({ where: { id: claim.id }, data: { domain: null } });
    forgetHost(claim.domain);
  }

  const existing = await currentRow(brandId);
  try {
    await vercelAddDomain(domain, {
      alreadyMine: existing?.domain === domain && existing.vercel_identifier === vercelProjectId(),
    });
  } catch (e) {
    // Not a 502: Cloudflare swaps those for its own page and hides the reason.
    return {
      ok: false,
      httpStatus: 409,
      error: e instanceof DomainError ? e.message : "Couldn't connect that domain. Please try again.",
    };
  }

  if (existing) {
    await prisma.brand_whitelabel.update({
      where: { id: existing.id },
      data: { domain, vercel_identifier: vercelProjectId() },
    });
    if (existing.domain && existing.domain !== domain) {
      // Only remove it from Vercel if it was ours (legacy rows lived in another project).
      if (existing.vercel_identifier === vercelProjectId()) await vercelRemoveDomain(existing.domain);
      forgetHost(existing.domain);
    }
  } else {
    await prisma.brand_whitelabel.create({
      data: { url_id: brandId, created_by: memberId, domain, vercel_identifier: vercelProjectId() },
    });
  }
  forgetHost(domain);

  return { ok: true, domain, status: await vercelDomainStatus(domain) };
}

export async function disconnectCustomDomain(brandId: number): Promise<void> {
  const row = await currentRow(brandId);
  if (!row?.domain) return;
  if (row.vercel_identifier === vercelProjectId()) await vercelRemoveDomain(row.domain);
  forgetHost(row.domain);
  await prisma.brand_whitelabel.update({ where: { id: row.id }, data: { domain: null } });
}
