import { NextRequest } from "next/server";
import { apiError, apiFailure, apiSuccess, handleCors, readJsonBody, invalidJsonError } from "@/lib/api/helpers";
import { type BrandCtx, ownedBrandFromKey } from "@/lib/api/owned-brand";
import { connectCustomDomain, disconnectCustomDomain, getCustomDomain } from "@/lib/custom-domain";

export async function OPTIONS() {
  return handleCors();
}

/** The brand's own address, whether it's live, and any DNS records still missing. */
export async function GET(req: NextRequest, ctx: BrandCtx) {
  try {
    const owned = await ownedBrandFromKey(req, ctx);
    if ("error" in owned) return owned.error;
    return apiSuccess(await getCustomDomain(owned.brand.id));
  } catch (error) {
    console.error("Get brand domain error:", error);
    return apiError("Internal server error", 500);
  }
}

/** Connect an address such as acme.toplocalvip.com. Safe to repeat. */
export async function POST(req: NextRequest, ctx: BrandCtx) {
  try {
    const owned = await ownedBrandFromKey(req, ctx);
    if ("error" in owned) return owned.error;
    const parsed = await readJsonBody(req);
    if (!parsed.ok) return invalidJsonError();
    const result = await connectCustomDomain({
      brandId: owned.brand.id,
      memberId: owned.memberId,
      domain: parsed.body?.domain,
    });
    if (!result.ok) return apiFailure(result.error, result.httpStatus, { code: result.code });
    return apiSuccess({ domain: result.domain, status: result.status }, 201);
  } catch (error) {
    console.error("Connect brand domain error:", error);
    return apiError("Internal server error", 500);
  }
}

export async function DELETE(req: NextRequest, ctx: BrandCtx) {
  try {
    const owned = await ownedBrandFromKey(req, ctx);
    if ("error" in owned) return owned.error;
    await disconnectCustomDomain(owned.brand.id);
    return apiSuccess({ message: "Domain disconnected" });
  } catch (error) {
    console.error("Disconnect brand domain error:", error);
    return apiError("Internal server error", 500);
  }
}
