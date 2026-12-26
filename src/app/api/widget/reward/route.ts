import { NextRequest, NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendCampaignRewardEmail } from "@/lib/campaign-email";
import { ZapierIntegration } from "@/lib/integrations/zapier";
import {
  REWARD_TX,
  claimCoupon,
  isEqualRewardType,
  lockParticipant,
} from "@/lib/campaign-reward";
import { isSaleCampaign } from "@/lib/sale-goal";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

/**
 * POST /api/widget/reward
 *
 * Claim a reward for a participant.
 * Body: { campaignId, participantId }
 * Checks if goal is met, assigns reward, returns reward info.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { campaignId, participantId } = body;

    if (!campaignId || !participantId) {
      return NextResponse.json(
        { error: "campaignId and participantId are required" },
        { status: 400, headers: corsHeaders }
      );
    }

    // Get campaign and reward config
    const [campaign, rewardConfig, participant] = await Promise.all([
      prisma.member_campaigns.findUnique({ where: { id: campaignId } }),
      prisma.campaign_reward.findFirst({ where: { campaign_id: campaignId } }),
      prisma.campaign_participants.findFirst({
        where: { id: participantId, campaign_id: campaignId },
      }),
    ]);

    if (!campaign || !participant) {
      return NextResponse.json(
        { error: "Campaign or participant not found" },
        { status: 404, headers: corsHeaders }
      );
    }

    if (!rewardConfig) {
      return NextResponse.json(
        { error: "No reward configured for this campaign" },
        { status: 404, headers: corsHeaders }
      );
    }

    // Check if already claimed
    const existingReward = await prisma.participants_rewards.findFirst({
      where: {
        campaign_id: campaignId,
        participant_id: participantId,
      },
    });

    if (existingReward) {
      // Return existing reward info
      return NextResponse.json(
        {
          success: true,
          alreadyClaimed: true,
          reward: {
            rewardType: existingReward.reward_type,
            couponCode: existingReward.coupon || undefined,
            redirectUrl: existingReward.redirect_url || undefined,
            customMessage: existingReward.custom_message || undefined,
            cashValue: existingReward.cash_value || undefined,
            tokenSymbol: existingReward.token_symbol || undefined,
            tokenAmount: existingReward.token_amount || undefined,
          },
        },
        { headers: corsHeaders }
      );
    }

    // Check if goal is met
    const referralCount = await prisma.campaign_participants.count({
      where: {
        campaign_id: campaignId,
        invited_by: participantId,
      },
    });

    const shares = await prisma.participants_share.findMany({
      where: {
        campaign_id: campaignId,
        participant_id: participantId,
      },
    });
    const clickCount = shares.reduce((sum, s) => sum + (s.clicks || 0), 0);

    // Sales campaigns reward each sale on their own; there's nothing to claim here.
    const perSale = await isSaleCampaign(campaign.id);
    const goalMet = !perSale && checkGoal(campaign, referralCount, clickCount);

    if (!goalMet) {
      return NextResponse.json(
        {
          success: false,
          error: "Goal not yet met",
          goalType: perSale ? "sale" : campaign.goal_type,
          goalNum:
            campaign.goal_type === "visit"
              ? campaign.num_visits
              : perSale || isEqualRewardType(campaign.reward_type)
                ? 1
                : campaign.num_signups,
          current:
            campaign.goal_type === "visit" ? clickCount : referralCount,
        },
        { status: 400, headers: corsHeaders }
      );
    }

    // One claim at a time per person, and each code goes to one person only.
    const claim = await prisma.$transaction(async (tx) => {
      await lockParticipant(participant.id, tx);
      const already = await tx.participants_rewards.findFirst({
        where: { campaign_id: campaign.id, participant_id: participant.id },
      });
      if (already) return { record: already, alreadyClaimed: true };

      let couponCode: string | undefined;
      if (campaign.reward_type === 1 || rewardConfig.coupon_filename) {
        const coupon = await claimCoupon(campaign.id, tx);
        // Don't record an empty reward: once codes are added, they can claim it.
        if (!coupon && campaign.reward_type === 1) return null;
        couponCode = coupon?.code || undefined;
      }

      const record = await tx.participants_rewards.create({
        data: {
          participant_id: participant.id,
          campaign_id: campaign.id,
          reward_type: campaign.reward_type,
          redirect_url: rewardConfig.redirect_url,
          coupon: couponCode,
          custom_message: rewardConfig.custom_message,
          token_address: rewardConfig.token_address,
          token_symbol: rewardConfig.token_symbol,
          token_amount: rewardConfig.token_amount
            ? parseFloat(rewardConfig.token_amount)
            : null,
          social_type: participant.invited_social || 1,
          cash_value: rewardConfig.cash_value,
        },
      });
      return { record, alreadyClaimed: false };
    }, REWARD_TX);

    if (!claim) {
      return NextResponse.json(
        {
          success: false,
          code: "NO_COUPONS",
          error: "You earned it! New reward codes are on the way. Please check back soon.",
        },
        { status: 409, headers: corsHeaders }
      );
    }
    const rewardRecord = claim.record;

    if (!claim.alreadyClaimed) {
    try {
      const brand = campaign.url_id
        ? await prisma.member_urls.findUnique({
            where: { id: campaign.url_id },
            select: { domain: true },
          })
        : null;

      await sendCampaignRewardEmail({
        to: participant.email,
        campaignName: campaign.name,
        participantName: participant.name,
        rewardSubject: campaign.reward_notify_subject,
        rewardMessage: campaign.reward_notify_message,
        fromName: brand?.domain || campaign.name,
        reward: rewardRecord,
      });
    } catch (emailError) {
      console.error("[widget/reward] Failed to send reward email:", emailError);
    }

    after(() =>
      ZapierIntegration.fireRewardEvent(campaign.member_id, {
        participant_id: participantId,
        campaign_id: campaignId,
        reward_type: rewardRecord.reward_type,
        coupon: rewardRecord.coupon || undefined,
        cash_value: rewardRecord.cash_value || undefined,
        reward_id: rewardRecord.id,
      }).catch((err) =>
        console.error("[widget/reward] Zapier webhook error:", err)
      )
    );
    }

    return NextResponse.json(
      {
        success: true,
        alreadyClaimed: claim.alreadyClaimed,
        reward: {
          rewardType: rewardRecord.reward_type,
          couponCode: rewardRecord.coupon || undefined,
          redirectUrl: rewardRecord.redirect_url || undefined,
          customMessage: rewardRecord.custom_message || undefined,
          cashValue: rewardRecord.cash_value || undefined,
          tokenSymbol: rewardRecord.token_symbol || undefined,
          tokenAmount: rewardRecord.token_amount || undefined,
        },
      },
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("[widget/reward] Error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: corsHeaders }
    );
  }
}

function checkGoal(
  campaign: {
    goal_type: string | null;
    num_visits: number | null;
    num_signups: number | null;
    reward_type: number;
  },
  referralCount: number,
  clickCount: number
): boolean {
  if (!campaign.goal_type) return false;

  if (campaign.goal_type === "visit" && campaign.num_visits) {
    return clickCount >= campaign.num_visits;
  }
  // Same rule as the automatic reward after a sign-up.
  if (campaign.goal_type === "signup" && isEqualRewardType(campaign.reward_type)) {
    return referralCount >= 1;
  }
  if (campaign.goal_type === "signup" && campaign.num_signups) {
    return referralCount >= campaign.num_signups;
  }
  return false;
}
