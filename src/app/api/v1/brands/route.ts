import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  authenticateApiKey,
  apiSuccess,
  apiError,
  handleCors,
  getPagination,
  readJsonBody,
  invalidJsonError,
} from "@/lib/api/helpers";
import { canMemberAddBrand } from "@/lib/member-subscription";
import { checkBrandSlug, claimBrandSlug, extractDomainFromUrl } from "@/lib/brand-access";
import { vnocBrandClaimGuard } from "@/lib/vnoc-brand-claim";
import { newBrandVerifyFields } from "@/lib/domain-verify";
import { siteCoveredByParent } from "@/lib/brand-site-check";
import { memberIdIsPlatformAdmin } from "@/lib/platform-admin";

export async function OPTIONS() {
  return handleCors();
}

export async function GET(req: NextRequest) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const { page, limit, skip } = getPagination(req);

    const [brands, total] = await Promise.all([
      prisma.member_urls.findMany({
        where: { member_id: memberId },
        orderBy: { date_added: "desc" },
        skip,
        take: limit,
      }),
      prisma.member_urls.count({ where: { member_id: memberId } }),
    ]);

    return apiSuccess({
      brands,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("List brands error:", error);
    return apiError("Internal server error", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const parsed = await readJsonBody(req);
    if (!parsed.ok) return invalidJsonError();
    const body = parsed.body;
    const { url, description, slug } = body;

    if (!url) {
      return apiError("URL is required", 400);
    }

    const canAdd = await canMemberAddBrand(memberId);
    if (!canAdd.ok) {
      return apiError(
        "You can set up 1 unpaid brand. Publish it, or use an agency plan, to add another.",
        403,
      );
    }

    if (slug) {
      const check = await checkBrandSlug({ slug, website: url });
      if (!check.available) {
        return apiError(
          `${check.message} Try "${check.suggestion}".`,
          check.reason === "taken" ? 409 : 400,
        );
      }
    }

    const domain = extractDomainFromUrl(url);
    const reserved = await vnocBrandClaimGuard({
      domain,
      memberId,
      api: true,
    });
    if (reserved) return reserved;

    // A subdomain of a site they already proved they own needs no second check.
    const verified =
      (await memberIdIsPlatformAdmin(memberId)) ||
      (await siteCoveredByParent(memberId, domain));

    const created = await prisma.member_urls.create({
      data: {
        url,
        description: description || null,
        member_id: memberId,
        domain,
        ...newBrandVerifyFields(verified),
      },
    });
    const claimed = await claimBrandSlug(created.id, slug, domain);

    return apiSuccess({ ...created, slug: claimed }, 201);
  } catch (error) {
    console.error("Create brand error:", error);
    return apiError("Internal server error", 500);
  }
}
