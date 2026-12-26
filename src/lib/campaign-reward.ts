import { after } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sendCampaignRewardEmail } from "@/lib/campaign-email";
import { ZapierIntegration } from "@/lib/integrations/zapier";
import { isMissingTable, isSaleCampaign } from "@/lib/sale-goal";

/** The normal client, or the one inside a transaction. */
type Db = Prisma.TransactionClient;

export const REWARD_TX = { maxWait: 5_000, timeout: 15_000 };

export type CampaignRewardConfig = {
  custom_message: string | null;
  cash_value: number | null;
  token_address: string | null;
  token_symbol: string | null;
  token_amount: string | null;
  redirect_url?: string | null;
};

export type ProcessRewardResult =
  | { type: "coupon"; code: string | null; remaining?: number; message?: string; reward_id?: number }
  | { type: "custom"; message: string | null; reward_id?: number }
  | { type: "token"; symbol: string | null; amount: number | null; reward_id?: number }
  | { type: "cash"; value: number | null; reward_id?: number }
  | { type: "unknown"; rewardType: number };

/** Coupon and custom-message rewards are given on the first friend, whatever the goal says. */
export function isEqualRewardType(rewardType: number) {
  return rewardType === 1 || rewardType === 3;
}

/**
 * Take one unused code. The UPDATE only counts if nobody else took the code
 * first, so two people can never get the same one.
 */
export async function claimCoupon(campaignId: number, db: Db = prisma) {
  const taken: number[] = [];
  for (let i = 0; i < 50; i++) {
    const coupon = await db.campaign_coupons.findFirst({
      where: {
        campaign_id: campaignId,
        is_used: false,
        ...(taken.length > 0 ? { id: { notIn: taken } } : {}),
      },
      orderBy: { id: "asc" },
    });
    if (!coupon) return null;
    const won = await db.$executeRaw`UPDATE campaign_coupons SET is_used = 1 WHERE id = ${coupon.id} AND is_used = 0`;
    if (Number(won) === 1) return coupon;
    taken.push(coupon.id);
  }
  throw new Error(`No coupon could be claimed for campaign ${campaignId}`);
}

/**
 * Makes rewards for one person wait for each other, until the transaction ends.
 * Uses its own InnoDB table: campaign_participants and participants_rewards are
 * MyISAM, so locking (or rolling back) their rows does nothing.
 */
export async function lockParticipant(participantId: number, tx: Db) {
  try {
    await tx.$executeRaw`INSERT INTO reward_locks (participant_id) VALUES (${participantId}) ON DUPLICATE KEY UPDATE participant_id = participant_id`;
  } catch (error) {
    // The table is added separately from the code; until then, no lock.
    if (!isMissingTable(error)) throw error;
  }
}

export async function countReferrerSignups(
  campaignId: number,
  referrerParticipantId: number,
  db: Db = prisma,
) {
  return db.campaign_participants.count({
    where: {
      campaign_id: campaignId,
      invited_by: referrerParticipantId,
    },
  });
}

export async function referrerShouldReceiveReward(
  campaign: { num_signups: number | null; reward_type: number },
  campaignId: number,
  referrerParticipantId: number,
  db: Db = prisma,
) {
  const existingReward = await db.participants_rewards.findFirst({
    where: {
      participant_id: referrerParticipantId,
      campaign_id: campaignId,
    },
  });
  if (existingReward) return false;

  const rewardType = campaign.reward_type;
  const numSignups = campaign.num_signups || 1;
  const referralCount = await countReferrerSignups(
    campaignId,
    referrerParticipantId,
    db,
  );
  return isEqualRewardType(rewardType) || referralCount >= numSignups;
}

export async function processReward(
  campaignId: number,
  participantId: number,
  rewardType: number,
  socialType: number,
  rewardConfig: CampaignRewardConfig,
  db: Db = prisma,
): Promise<ProcessRewardResult> {
  switch (rewardType) {
    case 1: {
      const coupon = await claimCoupon(campaignId, db);

      if (coupon) {
        const row = await db.participants_rewards.create({
          data: {
            participant_id: participantId,
            campaign_id: campaignId,
            reward_type: rewardType,
            social_type: socialType,
            coupon: coupon.code,
          },
        });

        const remaining = await db.campaign_coupons.count({
          where: { campaign_id: campaignId, is_used: false },
        });

        return { type: "coupon", code: coupon.code, remaining, reward_id: row?.id };
      }

      return {
        type: "coupon",
        code: null,
        message: "No more coupons available",
      };
    }

    case 3: {
      const row = await db.participants_rewards.create({
        data: {
          participant_id: participantId,
          campaign_id: campaignId,
          reward_type: rewardType,
          social_type: socialType,
          custom_message: rewardConfig.custom_message,
        },
      });

      return { type: "custom", message: rewardConfig.custom_message, reward_id: row?.id };
    }

    case 4: {
      const amount = rewardConfig.token_amount
        ? parseFloat(rewardConfig.token_amount)
        : null;
      const row = await db.participants_rewards.create({
        data: {
          participant_id: participantId,
          campaign_id: campaignId,
          reward_type: rewardType,
          social_type: socialType,
          token_address: rewardConfig.token_address,
          token_symbol: rewardConfig.token_symbol,
          token_amount: amount,
        },
      });

      return { type: "token", symbol: rewardConfig.token_symbol, amount, reward_id: row?.id };
    }

    case 5: {
      const row = await db.participants_rewards.create({
        data: {
          participant_id: participantId,
          campaign_id: campaignId,
          reward_type: rewardType,
          social_type: socialType,
          cash_value: rewardConfig.cash_value,
        },
      });

      return { type: "cash", value: rewardConfig.cash_value, reward_id: row?.id };
    }

    default:
      return { type: "unknown", rewardType };
  }
}

export async function notifyParticipantReward(
  campaign: {
    id: number;
    name: string;
    member_id: number;
    url_id: number | null;
    reward_notify_subject: string | null;
    reward_notify_message: string | null;
  },
  participantId: number,
  opts?: { rewardId?: number; orderId?: string },
) {
  const [participant, rewardRecord, brand] = await Promise.all([
    prisma.campaign_participants.findFirst({
      where: { id: participantId, campaign_id: campaign.id },
    }),
    prisma.participants_rewards.findFirst({
      where: {
        participant_id: participantId,
        campaign_id: campaign.id,
        ...(opts?.rewardId ? { id: opts.rewardId } : {}),
      },
      orderBy: { id: "desc" },
    }),
    campaign.url_id
      ? prisma.member_urls.findUnique({
          where: { id: campaign.url_id },
          select: { domain: true },
        })
      : Promise.resolve(null),
  ]);

  if (!participant || !rewardRecord) return;

  try {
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
    console.error("[campaign-reward] Failed to send reward email:", emailError);
  }

  after(() =>
    ZapierIntegration.fireRewardEvent(campaign.member_id, {
      participant_id: participantId,
      campaign_id: campaign.id,
      reward_type: rewardRecord.reward_type,
      coupon: rewardRecord.coupon || undefined,
      cash_value: rewardRecord.cash_value || undefined,
      reward_id: rewardRecord.id,
      order_id: opts?.orderId,
    }).catch((err) =>
      console.error("[campaign-reward] Zapier webhook error:", err),
    ),
  );
}

/**
 * After a new signup with invited_by, reward the referrer when the goal is met.
 * Shared by widget signup and v1 signups/referral.
 */
export async function tryRewardReferrerAfterSignup(opts: {
  campaign: {
    id: number;
    name: string;
    member_id: number;
    url_id: number | null;
    goal_type: string | null;
    num_signups: number | null;
    reward_type: number;
    reward_invited: boolean | null;
    reward_notify_subject: string | null;
    reward_notify_message: string | null;
  };
  referrerParticipantId: number;
  socialType: number;
  inviteeParticipantId?: number;
  notify?: boolean;
}) {
  if (opts.campaign.goal_type !== "signup") {
    return null;
  }

  // These reward sales sent to /v1/sales, never sign-ups.
  if (await isSaleCampaign(opts.campaign.id)) return null;

  const rewardConfig = await prisma.campaign_reward.findFirst({
    where: { campaign_id: opts.campaign.id },
  });
  if (!rewardConfig) return null;

  const { campaign, referrerParticipantId, socialType } = opts;
  const inviteeId = campaign.reward_invited ? opts.inviteeParticipantId : undefined;

  // Two friends joining at the same moment must not earn the reward twice.
  const given = await prisma.$transaction(async (tx) => {
    await lockParticipant(referrerParticipantId, tx);
    if (!(await referrerShouldReceiveReward(campaign, campaign.id, referrerParticipantId, tx))) {
      return null;
    }
    const referrer = await processReward(
      campaign.id,
      referrerParticipantId,
      campaign.reward_type,
      socialType,
      rewardConfig,
      tx,
    );
    const invitee = inviteeId
      ? await processReward(
          campaign.id,
          inviteeId,
          campaign.reward_type,
          socialType,
          rewardConfig,
          tx,
        )
      : undefined;
    return { referrer, invitee };
  }, REWARD_TX);
  if (!given) return null;

  if (opts.notify) {
    await notifyParticipantReward(campaign, referrerParticipantId);
    if (inviteeId) await notifyParticipantReward(campaign, inviteeId);
  }

  return given;
}
