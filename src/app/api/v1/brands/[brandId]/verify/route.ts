import { NextRequest } from "next/server";
import { apiError, apiFailure, apiSuccess, handleCors } from "@/lib/api/helpers";
import { type BrandCtx, ownedBrandFromKey } from "@/lib/api/owned-brand";
import { runSiteCheck, siteCheckInfo } from "@/lib/brand-site-check";
import { DOMAIN_UNVERIFIED_CODE } from "@/lib/domain-verify";

export async function OPTIONS() {
  return handleCors();
}

/** The snippet to put on the brand's site, and whether it has been found. */
export async function GET(req: NextRequest, ctx: BrandCtx) {
  try {
    const owned = await ownedBrandFromKey(req, ctx);
    if ("error" in owned) return owned.error;
    return apiSuccess(await siteCheckInfo(owned.brand));
  } catch (error) {
    console.error("Get site check error:", error);
    return apiError("Internal server error", 500);
  }
}

/** Check the site now. */
export async function POST(req: NextRequest, ctx: BrandCtx) {
  try {
    const owned = await ownedBrandFromKey(req, ctx);
    if ("error" in owned) return owned.error;
    const { error, httpStatus, ...info } = await runSiteCheck(owned.brand);
    if (error) {
      return apiFailure(error, httpStatus, {
        code: httpStatus === 400 ? DOMAIN_UNVERIFIED_CODE : "RATE_LIMITED",
        data: info,
      });
    }
    return apiSuccess(info);
  } catch (error) {
    console.error("Run site check error:", error);
    return apiError("Internal server error", 500);
  }
}
