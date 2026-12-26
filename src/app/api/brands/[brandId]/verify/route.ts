import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getBrandIfAccessible } from "@/lib/brand-access";
import { runSiteCheck, siteCheckInfo } from "@/lib/brand-site-check";
import { DOMAIN_UNVERIFIED_CODE, markBrandDomainVerified } from "@/lib/domain-verify";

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

export async function GET(_req: NextRequest, ctx: Ctx) {
  const loaded = await loadOwnedBrand(ctx);
  if ("error" in loaded) return loaded.error;
  return NextResponse.json(await siteCheckInfo(loaded.brand));
}

export async function POST(_req: NextRequest, ctx: Ctx) {
  const loaded = await loadOwnedBrand(ctx);
  if ("error" in loaded) return loaded.error;
  const { brand, isAdmin } = loaded;

  if (isAdmin && !brand.domain_verified_at) {
    await markBrandDomainVerified(brand.id);
    return NextResponse.json({ ...(await siteCheckInfo(brand)), verified: true });
  }

  const { httpStatus, ...result } = await runSiteCheck(brand);
  return NextResponse.json(
    result.error && httpStatus === 400
      ? { ...result, code: DOMAIN_UNVERIFIED_CODE }
      : result,
    { status: httpStatus },
  );
}
