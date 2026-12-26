import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  authenticateApiKey,
  apiSuccess,
  apiError,
  handleCors,
  parseId,
  readJsonBody,
  invalidJsonError,
} from "@/lib/api/helpers";
import { checkBrandSlug, extractDomainFromUrl } from "@/lib/brand-access";
import { vnocBrandClaimGuard } from "@/lib/vnoc-brand-claim";
import { newDomainVerifyToken } from "@/lib/domain-verify";
import { siteCoveredByParent } from "@/lib/brand-site-check";
import { disconnectCustomDomain } from "@/lib/custom-domain";

export async function OPTIONS() {
  return handleCors();
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ brandId: string }> },
) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const { brandId } = await params;
    const id = parseId(brandId);
    if (id === null) {
      return apiError("Brand not found", 404);
    }

    const brand = await prisma.member_urls.findFirst({
      where: { id, member_id: memberId },
    });

    if (!brand) {
      return apiError("Brand not found", 404);
    }

    return apiSuccess(brand);
  } catch (error) {
    console.error("Get brand error:", error);
    return apiError("Internal server error", 500);
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ brandId: string }> },
) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const { brandId } = await params;
    const id = parseId(brandId);
    if (id === null) {
      return apiError("Brand not found", 404);
    }

    const existing = await prisma.member_urls.findFirst({
      where: { id, member_id: memberId },
    });

    if (!existing) {
      return apiError("Brand not found", 404);
    }

    const parsed = await readJsonBody(req);
    if (!parsed.ok) return invalidJsonError();
    const { url, description, logo_url, background_image, slug } = parsed.body;

    if (url !== undefined && url !== existing.url) {
      const reserved = await vnocBrandClaimGuard({
        domain: extractDomainFromUrl(url),
        memberId,
        excludeBrandId: id,
        api: true,
      });
      if (reserved) return reserved;
    }

    let nextSlug: string | undefined;
    if (slug !== undefined && slug !== existing.slug) {
      const check = await checkBrandSlug({ slug, excludeBrandId: id });
      if (!check.available) {
        return apiError(
          `${check.message} Try "${check.suggestion}".`,
          check.reason === "taken" ? 409 : 400,
        );
      }
      nextSlug = check.slug;
    }

    const urlChanged = url !== undefined && url !== existing.url;
    const updated = await prisma.member_urls.update({
      where: { id },
      data: {
        ...(url !== undefined && { url }),
        ...(description !== undefined && { description }),
        ...(logo_url !== undefined && { logo_url }),
        ...(background_image !== undefined && { background_image }),
        ...(nextSlug !== undefined && { slug: nextSlug }),
        ...(url !== undefined && {
          domain: (() => {
            try {
              return new URL(url).hostname;
            } catch {
              return url.replace(/^https?:\/\//, "").split("/")[0];
            }
          })(),
        }),
        ...(urlChanged && {
          domain_verify_token: newDomainVerifyToken(),
          domain_verified_at: (await siteCoveredByParent(memberId, extractDomainFromUrl(url)))
            ? new Date()
            : null,
        }),
      },
    });

    return apiSuccess(updated);
  } catch (error) {
    console.error("Update brand error:", error);
    return apiError("Internal server error", 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ brandId: string }> },
) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const { brandId } = await params;
    const id = parseId(brandId);
    if (id === null) {
      return apiError("Brand not found", 404);
    }

    const existing = await prisma.member_urls.findFirst({
      where: { id, member_id: memberId },
    });

    if (!existing) {
      return apiError("Brand not found", 404);
    }

    // Free the address so it can be used again.
    await disconnectCustomDomain(id);
    await prisma.member_urls.delete({ where: { id } });

    return apiSuccess({ message: "Brand deleted successfully" });
  } catch (error) {
    console.error("Delete brand error:", error);
    return apiError("Internal server error", 500);
  }
}
