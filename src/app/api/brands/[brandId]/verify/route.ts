import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getBrandIfAccessible } from "@/lib/brand-access";
import { rateLimit } from "@/lib/rate-limit";
import {
  DOMAIN_UNVERIFIED_CODE,
  ensureBrandVerifyToken,
  fetchBrandHomepage,
  htmlContainsVerifyToken,
  isBrandDomainVerified,
  markBrandDomainVerified,
  verificationMetaTag,
  verificationSnippet,
} from "@/lib/domain-verify";

const HOUR = 3600_000;

type Ctx = { params: Promise<{ brandId: string }> };

async function loadOwnedBrand(ctx: Ctx) {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const memberId = parseInt(session.user.id, 10);
  const isAdmin = Boolean((session.user as { isAdmin?: boolean }).isAdmin);
  const brandId = parseInt((await ctx.params).brandId, 10);
  if (!Number.isFinite(brandId)) {
    return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  }
  const brand = await getBrandIfAccessible(brandId, memberId, isAdmin);
  if (!brand) {
    return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  }
  return { brand, isAdmin };
}

function payload(
  brand: {
    id: number;
    url: string;
    domain: string;
    domain_verify_token: string | null;
    domain_verified_at: Date | null;
    in_vnoc: boolean | null;
    vnoc_id: number | null;
  },
  token: string,
) {
  const verified = isBrandDomainVerified(brand);
  return {
    verified,
    token,
    snippet: verificationSnippet(token),
    meta: verificationMetaTag(token),
    domain: brand.domain,
    url: brand.url,
  };
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const loaded = await loadOwnedBrand(ctx);
  if ("error" in loaded) return loaded.error;
  const token = await ensureBrandVerifyToken(loaded.brand.id);
  return NextResponse.json(payload({ ...loaded.brand, domain_verify_token: token }, token));
}

export async function POST(_req: NextRequest, ctx: Ctx) {
  const loaded = await loadOwnedBrand(ctx);
  if ("error" in loaded) return loaded.error;
  const { brand, isAdmin } = loaded;

  if (isAdmin || isBrandDomainVerified(brand)) {
    if (!brand.domain_verified_at) {
      await markBrandDomainVerified(brand.id);
    }
    const token = await ensureBrandVerifyToken(brand.id);
    return NextResponse.json({
      ...payload({ ...brand, domain_verify_token: token, domain_verified_at: new Date() }, token),
      verified: true,
    });
  }

  if (!rateLimit(`domain-verify:${brand.id}`, 10, HOUR)) {
    return NextResponse.json(
      { error: "Too many verification attempts. Try again in a bit." },
      { status: 429 },
    );
  }

  const token = await ensureBrandVerifyToken(brand.id);
  const page = await fetchBrandHomepage(brand.url);
  if (!page.ok) {
    return NextResponse.json(
      {
        error: page.hostMismatch
          ? "Your site redirected to a different domain. Host the snippet on the same website you added."
          : "We couldn't load your homepage. Check the URL and try again.",
        code: DOMAIN_UNVERIFIED_CODE,
        verified: false,
        token,
        snippet: verificationSnippet(token),
        meta: verificationMetaTag(token),
      },
      { status: 400 },
    );
  }

  if (!htmlContainsVerifyToken(page.html, token)) {
    return NextResponse.json(
      {
        error:
          "We didn't find the snippet on your homepage yet. Paste it in the <head>, publish the page, then click Verify.",
        code: DOMAIN_UNVERIFIED_CODE,
        verified: false,
        token,
        snippet: verificationSnippet(token),
        meta: verificationMetaTag(token),
      },
      { status: 400 },
    );
  }

  await markBrandDomainVerified(brand.id);
  return NextResponse.json({
    ...payload({ ...brand, domain_verify_token: token, domain_verified_at: new Date() }, token),
    verified: true,
  });
}
