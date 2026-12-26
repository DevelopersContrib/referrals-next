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
import { denyIfBrandDomainUnverified } from "@/lib/domain-verify";
import { isBrandGrowthEntitled } from "@/lib/member-subscription";
import { isSaleCampaign, parseGoal, setSaleGoal } from "@/lib/sale-goal";

export async function OPTIONS() {
  return handleCors();
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ campaignId: string }> }
) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const { campaignId } = await params;
    const id = parseId(campaignId);
    if (id === null) {
      return apiError("Campaign not found", 404);
    }

    const campaign = await prisma.member_campaigns.findFirst({
      where: { id, member_id: memberId },
    });

    if (!campaign) {
      return apiError("Campaign not found", 404);
    }

    // Include widget and reward info
    const [perSale, widget, reward, contest] = await Promise.all([
      isSaleCampaign(id),
      prisma.campaign_widget.findFirst({ where: { campaign_id: id } }),
      prisma.campaign_reward.findFirst({ where: { campaign_id: id } }),
      prisma.campaign_contest.findFirst({ where: { campaign_id: id } }),
    ]);

    return apiSuccess({
      ...campaign,
      ...(perSale ? { goal_type: "sale" } : {}),
      widget,
      reward,
      contest,
    });
  } catch (error) {
    console.error("Get campaign error:", error);
    return apiError("Internal server error", 500);
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ campaignId: string }> }
) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const { campaignId } = await params;
    const id = parseId(campaignId);
    if (id === null) {
      return apiError("Campaign not found", 404);
    }

    const existing = await prisma.member_campaigns.findFirst({
      where: { id, member_id: memberId },
    });

    if (!existing) {
      return apiError("Campaign not found", 404);
    }

    const parsed = await readJsonBody(req);
    if (!parsed.ok) return invalidJsonError();
    const body = parsed.body;
    const {
      name,
      type_id,
      reward_type,
      allow_email,
      goal_type,
      num_signups,
      publish,
      num_visits,
    } = body;

    const goal = goal_type === undefined ? undefined : parseGoal(goal_type);
    if (goal === null) {
      return apiError("goal_type must be signup, visit or sale", 400);
    }
    if (publish !== undefined && publish !== "public" && publish !== "private") {
      return apiError("publish must be public or private", 400);
    }
    if (publish === "public" && existing.url_id) {
      if (!(await isBrandGrowthEntitled(existing.url_id))) {
        return apiError(
          "An active subscription is required to publish referral programs.",
          403,
        );
      }
      const unverified = await denyIfBrandDomainUnverified(existing.url_id, "v1");
      if (unverified) return unverified;
    }

    // Before the update, so a campaign never goes live with the wrong goal.
    if (goal) await setSaleGoal(id, goal.sale);
    const updated = await prisma.member_campaigns.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(type_id !== undefined && { type_id }),
        ...(reward_type !== undefined && { reward_type }),
        ...(allow_email !== undefined && { allow_email }),
        ...(goal && { goal_type: goal.goalType }),
        ...(num_signups !== undefined && { num_signups }),
        ...(publish !== undefined && { publish }),
        ...(num_visits !== undefined && { num_visits }),
      },
    });

    return apiSuccess({
      ...updated,
      ...((goal ? goal.sale : await isSaleCampaign(id)) ? { goal_type: "sale" } : {}),
    });
  } catch (error) {
    console.error("Update campaign error:", error);
    return apiError("Internal server error", 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ campaignId: string }> }
) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const { campaignId } = await params;
    const id = parseId(campaignId);
    if (id === null) {
      return apiError("Campaign not found", 404);
    }

    const existing = await prisma.member_campaigns.findFirst({
      where: { id, member_id: memberId },
    });

    if (!existing) {
      return apiError("Campaign not found", 404);
    }

    // Delete related records first
    await Promise.all([
      prisma.campaign_widget.deleteMany({ where: { campaign_id: id } }),
      prisma.campaign_reward.deleteMany({ where: { campaign_id: id } }),
      prisma.campaign_contest.deleteMany({ where: { campaign_id: id } }),
      prisma.campaign_coupons.deleteMany({ where: { campaign_id: id } }),
      prisma.campaign_social_content.deleteMany({ where: { campaign_id: id } }),
      prisma.campaign_socials_allowed.deleteMany({ where: { campaign_id: id } }),
    ]);

    await setSaleGoal(id, false);
    await prisma.member_campaigns.delete({ where: { id } });

    return apiSuccess({ message: "Campaign deleted successfully" });
  } catch (error) {
    console.error("Delete campaign error:", error);
    return apiError("Internal server error", 500);
  }
}
