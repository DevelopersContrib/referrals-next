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
import { tryRewardReferrerAfterSignup } from "@/lib/campaign-reward";
import { parseReferralCode } from "@/lib/referral-code";
import { fireSignupSideEffects } from "@/lib/signup-side-effects";
import { normalizeEmail } from "@/lib/valid-email";
import {
  SHARE_SOCIAL_DIRECT,
  ensureParticipantShare,
} from "@/lib/widget-share-tracking";
import {
  assertCanAcceptParticipant,
  participantCapApiError,
  programNotLiveMessage,
} from "@/lib/member-subscription";

export async function OPTIONS() {
  return handleCors();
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
    const { campaign_id, email, name, referral_url, ip_address } = body;

    if (!campaign_id || !email || !name) {
      return apiError("campaign_id, email, and name are required", 400);
    }

    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) {
      return apiError("email is not valid", 400);
    }

    // Verify campaign belongs to the member
    const campaign = await prisma.member_campaigns.findFirst({
      where: { id: campaign_id, member_id: memberId },
    });

    if (!campaign) {
      return apiError("Campaign not found or access denied", 404);
    }

    // Optional: the code (or link) of the participant who referred them.
    const rawCode = body.code ?? body.referral_code;
    let referrerId: number | null = null;
    let referrerSocial = SHARE_SOCIAL_DIRECT;
    if (rawCode) {
      const share = parseReferralCode(rawCode);
      const referrer =
        share && share.campaignId === campaign.id
          ? await prisma.campaign_participants.findFirst({
              where: { id: share.participantId, campaign_id: campaign.id },
              select: { id: true },
            })
          : null;
      if (!share || !referrer) {
        return apiError("Invalid code parameter", 400);
      }
      referrerId = referrer.id;
      referrerSocial = share.socialType || SHARE_SOCIAL_DIRECT;
    }

    // Check for duplicate participant
    const existing = await prisma.campaign_participants.findFirst({
      where: { campaign_id, email: normalizedEmail },
    });

    if (existing) {
      return apiError("Participant already signed up for this campaign", 409);
    }

    const cap = await assertCanAcceptParticipant(campaign.url_id, {
      email: normalizedEmail,
    });
    if (!cap.ok) {
      if (cap.reason === "not_live") {
        return apiError(programNotLiveMessage(), 403);
      }
      return participantCapApiError();
    }

    const participant = await prisma.campaign_participants.create({
      data: {
        campaign_id,
        email: normalizedEmail,
        name,
        referral_url: referral_url || null,
        ...(referrerId
          ? { invited_by: referrerId, invited_social: referrerSocial }
          : {}),
        ip_address: ip_address || null,
        date_signedup: new Date(),
      },
    });

    fireSignupSideEffects(memberId, participant);

    // The participant's own link, ready to show them.
    const { url: shareUrl } = await ensureParticipantShare({
      campaignId: campaign.id,
      participantId: participant.id,
      socialTypeId: SHARE_SOCIAL_DIRECT,
    });

    const rewardResult = referrerId
      ? await tryRewardReferrerAfterSignup({
          campaign,
          referrerParticipantId: referrerId,
          socialType: referrerSocial,
          inviteeParticipantId: campaign.reward_invited
            ? participant.id
            : undefined,
          notify: true,
        })
      : null;

    return apiSuccess(
      {
        ...participant,
        share_url: shareUrl,
        ...(rewardResult ? { reward: rewardResult.referrer } : {}),
      },
      201,
    );
  } catch (error) {
    console.error("Signup error:", error);
    return apiError("Internal server error", 500);
  }
}
