import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  authenticateApiKey,
  apiSuccess,
  apiError,
  handleCors,
  readJsonBody,
  invalidJsonError,
} from "@/lib/api/helpers";
import { logApiCall } from "@/lib/api/log-call";
import { tryRewardReferrerAfterSignup } from "@/lib/campaign-reward";
import { parseReferralCode } from "@/lib/referral-code";
import { fireSignupSideEffects } from "@/lib/signup-side-effects";
import { normalizeEmail } from "@/lib/valid-email";
import {
  assertCanAcceptParticipant,
  participantCapApiError,
  programNotLiveMessage,
} from "@/lib/member-subscription";
import { isCampaignPubliclyLive } from "@/lib/campaign-live";
import {
  SHARE_SOCIAL_DIRECT,
  ensureParticipantShare,
} from "@/lib/widget-share-tracking";

export async function OPTIONS() {
  return handleCors();
}

/**
 * POST /v1/signups/referral
 * Record a conversion that came from a participant's share link.
 * `code` (or `referral_code`) is the code in a /t/ link, or the whole link.
 */
export async function POST(req: NextRequest) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const apiKey = req.headers.get("x-api-key") || "";
    logApiCall(apiKey, "v1/signups/referral", req);

    const parsed = await readJsonBody(req);
    if (!parsed.ok) return invalidJsonError();
    const body = parsed.body ?? {};
    const { name } = body;
    const code = body.code ?? body.referral_code;
    const ip = body.ip ?? body.ip_address;

    if (!code) {
      return apiError("code parameter is required", 400);
    }
    if (!body.email) {
      return apiError("email is required", 400);
    }
    if (!name) {
      return apiError("name is required", 400);
    }
    const email = normalizeEmail(body.email);
    if (!email) {
      return apiError("email is not valid", 400);
    }

    const share = parseReferralCode(code);
    if (!share) {
      return apiError("Invalid code parameter", 400);
    }
    const { campaignId, participantId, invitedEmailId } = share;
    const socialType = share.socialType || SHARE_SOCIAL_DIRECT;

    // Only the campaign's owner can record its conversions.
    const campaign = await prisma.member_campaigns.findFirst({
      where: { id: campaignId, member_id: memberId },
    });
    if (!campaign) {
      return apiError("Campaign not found or access denied", 404);
    }
    if (campaign.goal_type === "visit") {
      return apiError("Code is incompatible for this campaign", 400);
    }
    if (!(await isCampaignPubliclyLive(campaign))) {
      return apiError(programNotLiveMessage(), 403);
    }

    const referrer = await prisma.campaign_participants.findFirst({
      where: { id: participantId, campaign_id: campaignId },
      select: { id: true, email: true },
    });
    if (!referrer) {
      return apiError("Invalid code parameter", 400);
    }
    if (referrer.email.toLowerCase().trim() === email) {
      return apiError("Participants can't refer themselves", 400);
    }

    const existing = await prisma.campaign_participants.findFirst({
      where: { campaign_id: campaignId, email },
    });

    if (existing?.invited_by != null) {
      return apiSuccess({
        message: "User already invited by another user",
        id: existing.id,
      });
    }

    let participant;
    if (existing) {
      participant = await prisma.campaign_participants.update({
        where: { id: existing.id },
        data: {
          name,
          invited_by: referrer.id,
          invited_social: socialType,
          ip_address: ip || null,
        },
      });
    } else {
      const cap = await assertCanAcceptParticipant(campaign.url_id, { email });
      if (!cap.ok) {
        if (cap.reason === "not_live") {
          return apiError(programNotLiveMessage(), 403);
        }
        return participantCapApiError();
      }
      participant = await prisma.campaign_participants.create({
        data: {
          name,
          email,
          campaign_id: campaignId,
          invited_by: referrer.id,
          invited_social: socialType,
          ip_address: ip || null,
        },
      });
      fireSignupSideEffects(memberId, participant);
    }

    const { url: shareUrl } = await ensureParticipantShare({
      campaignId,
      participantId: participant.id,
      socialTypeId: SHARE_SOCIAL_DIRECT,
    });

    const rewardResult = await tryRewardReferrerAfterSignup({
      campaign,
      referrerParticipantId: referrer.id,
      socialType,
      inviteeParticipantId: campaign.reward_invited
        ? participant.id
        : undefined,
      notify: true,
    });

    const result = {
      id: participant.id,
      participant: {
        id: participant.id,
        campaign_id: campaignId,
        email: participant.email,
        name: participant.name,
        invited_by: referrer.id,
        ...(invitedEmailId ? { invited_email_id: invitedEmailId } : {}),
      },
      share_url: shareUrl,
    };

    if (rewardResult) {
      return apiSuccess(
        { message: "User added", ...result, reward: rewardResult.referrer },
        201,
      );
    }

    const existingReward = await prisma.participants_rewards.findFirst({
      where: { participant_id: referrer.id, campaign_id: campaignId },
    });

    return apiSuccess(
      {
        message: existingReward
          ? "User added, reward already received"
          : "User added",
        ...result,
      },
      201,
    );
  } catch (error) {
    console.error("Referral signup error:", error);
    return apiError("Internal server error", 500);
  }
}
