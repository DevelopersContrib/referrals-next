import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  authenticateApiKey,
  apiSuccess,
  apiError,
  handleCors,
  getPagination,
  parseId,
  readJsonBody,
  invalidJsonError,
} from "@/lib/api/helpers";
import { isBrandGrowthEntitled } from "@/lib/member-subscription";
import { createCampaignWithGoal, parseGoal, saleCampaignIds } from "@/lib/sale-goal";
import { denyIfBrandDomainUnverified } from "@/lib/domain-verify";
import { sanitizeRewardInput } from "@/lib/reward-types";
import { sanitizeWidgetSettings } from "@/lib/widget-settings";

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
    const url = new URL(req.url);
    const brandId = url.searchParams.get("brand_id");

    const where: Record<string, unknown> = { member_id: memberId };
    if (brandId) {
      const id = parseId(brandId);
      if (id === null) {
        return apiError("Brand not found", 404);
      }
      where.url_id = id;
    }

    const [campaigns, total] = await Promise.all([
      prisma.member_campaigns.findMany({
        where,
        orderBy: { date_added: "desc" },
        skip,
        take: limit,
      }),
      prisma.member_campaigns.count({ where }),
    ]);

    const perSale = await saleCampaignIds(campaigns.map((c) => c.id));

    return apiSuccess({
      campaigns: campaigns.map((c) =>
        perSale.has(c.id) ? { ...c, goal_type: "sale" } : c,
      ),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("List campaigns error:", error);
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
    const {
      name,
      url_id,
      type_id,
      reward_type,
      num_signups,
      num_visits,
      publish,
      reward,
      coupons,
      widget,
    } = body;
    const goal = parseGoal(body.goal_type ?? "signup");
    if (!goal) {
      return apiError("goal_type must be signup, visit or sale", 400);
    }
    const { goalType, sale } = goal;

    if (!name || !url_id) {
      return apiError("Name and url_id (brand) are required", 400);
    }

    // Verify brand belongs to member
    const brand = await prisma.member_urls.findFirst({
      where: { id: url_id, member_id: memberId },
    });

    if (!brand) {
      return apiError("Brand not found or does not belong to you", 404);
    }

    const paid = await isBrandGrowthEntitled(brand.id);
    const resolvedPublish =
      publish === "public" || publish === "private"
        ? publish
        : paid
          ? "public"
          : "private";
    if (resolvedPublish === "public" && !paid) {
      return apiError(
        "An active subscription is required to publish referral programs.",
        403
      );
    }
    if (resolvedPublish === "public") {
      const unverified = await denyIfBrandDomainUnverified(brand.id, "v1");
      if (unverified) return unverified;
    }

    const campaign = await createCampaignWithGoal(
      {
        name,
        url_id,
        member_id: memberId,
        type_id: type_id || 1,
        reward_type: reward_type || 1,
        goal_type: goalType,
        num_signups: num_signups || (goalType === "signup" ? 1 : undefined),
        num_visits: num_visits || (goalType === "visit" ? 1 : undefined),
        publish: resolvedPublish,
        date_added: new Date(),
      },
      sale,
    );

    // Same parts the dashboard creates. Without the reward row nobody is rewarded.
    const widgetRow = await prisma.campaign_widget.create({
      data: {
        campaign_id: campaign.id,
        header_title: String(name).slice(0, 100),
        description: `Join ${name} and earn rewards!`,
        button_text: "Join Now",
        color: "6366f1",
        button_color: "6366f1",
        ...sanitizeWidgetSettings(widget),
      },
    });
    const rewardRow = await prisma.campaign_reward.create({
      data: { campaign_id: campaign.id, ...sanitizeRewardInput(reward) },
    });
    const codes: string[] = Array.isArray(coupons)
      ? [
          ...new Set(
            coupons.map((c: unknown) => String(c).trim().slice(0, 100)).filter(Boolean),
          ),
        ]
      : [];
    if (codes.length > 0) {
      await prisma.campaign_coupons.createMany({
        data: codes.map((code) => ({
          campaign_id: campaign.id,
          code,
          is_used: false,
        })),
      });
    }

    return apiSuccess(
      { ...campaign, ...(sale ? { goal_type: "sale" } : {}), widget: widgetRow, reward: rewardRow, coupons_added: codes.length },
      201,
    );
  } catch (error) {
    console.error("Create campaign error:", error);
    return apiError("Internal server error", 500);
  }
}
