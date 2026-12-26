import type { campaign_participants, member_campaigns } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  REWARD_TX,
  type ProcessRewardResult,
  notifyParticipantReward,
  processReward,
} from "@/lib/campaign-reward";
import { isCampaignPubliclyLive } from "@/lib/campaign-live";
import { assertCanAcceptParticipant, programNotLiveMessage } from "@/lib/member-subscription";
import { parseReferralCode } from "@/lib/referral-code";
import { isSaleCampaign } from "@/lib/sale-goal";
import { fireSignupSideEffects } from "@/lib/signup-side-effects";
import { normalizeEmail } from "@/lib/valid-email";
import { SHARE_SOCIAL_DIRECT } from "@/lib/widget-share-tracking";

export type SaleResult =
  | {
      ok: true;
      created: boolean;
      message: string;
      duplicate: boolean;
      orderId: string;
      referrerId: number | null;
      buyerId: number | null;
      reward: ProcessRewardResult | null;
      rewardId: number | null;
    }
  | { ok: false; httpStatus: number; error: string; code?: string };

/** Coupon, message, token and cash. A redirect can't be given for a sale. */
const SALE_REWARD_TYPES = new Set([1, 3, 4, 5]);

const fail = (httpStatus: number, error: string, code?: string): SaleResult => ({
  ok: false,
  httpStatus,
  error,
  code,
});

/**
 * Record one paid order and reward the person who referred the buyer.
 *
 * The buyer is matched by email, so someone who joined through a link weeks ago
 * needs no code. Each order_id counts once per campaign: repeating a call is
 * safe and returns the first result.
 */
export async function recordSale(
  memberId: number,
  input: Record<string, unknown>,
): Promise<SaleResult> {
  const orderId = String(input.order_id ?? "").trim();
  if (!orderId) return fail(400, "order_id is required");
  if (orderId.length > 100) return fail(400, "order_id can be at most 100 characters");
  if (!input.email) return fail(400, "email is required");
  const email = normalizeEmail(input.email);
  if (!email) return fail(400, "email is not valid");

  let amount: number | null = null;
  if (input.amount !== undefined && input.amount !== null && input.amount !== "") {
    amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount < 0 || amount >= 1e10) {
      return fail(400, "amount is not valid");
    }
  }
  let currency: string | null = null;
  if (input.currency) {
    currency = String(input.currency).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) return fail(400, "currency must be a 3-letter code like USD");
  }

  const rawCode = input.code ?? input.referral_code;
  const share = rawCode ? parseReferralCode(rawCode) : null;
  if (rawCode && !share) return fail(400, "Invalid code parameter");
  const askedId = Number(input.campaign_id);
  const campaignId = share?.campaignId ?? askedId;
  if (!Number.isSafeInteger(campaignId) || campaignId <= 0) {
    return fail(400, "Send the referrer's code, or the campaign_id");
  }
  if (share && input.campaign_id != null && askedId !== share.campaignId) {
    return fail(400, "code belongs to a different campaign");
  }

  const campaign = await prisma.member_campaigns.findFirst({
    where: { id: campaignId, member_id: memberId },
  });
  if (!campaign) return fail(404, "Campaign not found or access denied");
  if (!(await isSaleCampaign(campaign.id))) {
    return fail(
      400,
      'This campaign doesn\'t reward sales. Set its goal_type to "sale" first.',
      "NOT_A_SALES_CAMPAIGN",
    );
  }

  const existing = await prisma.campaign_sales.findUnique({
    where: { campaign_id_order_id: { campaign_id: campaign.id, order_id: orderId } },
  });
  const buyer = { email, name: String(input.name ?? "").trim().slice(0, 100) };
  if (existing) return settleSale(memberId, campaign, existing.id, buyer, true);

  if (!(await isCampaignPubliclyLive(campaign))) {
    return fail(403, programNotLiveMessage(), "NOT_LIVE");
  }

  const known = await prisma.campaign_participants.findFirst({
    where: { campaign_id: campaign.id, email },
    orderBy: { id: "asc" },
  });

  // Whoever brought them in first keeps the credit, whatever link was used today.
  const referrerId = known?.invited_by ?? share?.participantId ?? null;
  if (referrerId === null) {
    return {
      ok: true,
      created: false,
      message: "Nobody referred this buyer, so there is no reward",
      duplicate: false,
      orderId,
      referrerId: null,
      buyerId: known?.id ?? null,
      reward: null,
      rewardId: null,
    };
  }
  const referrer = await prisma.campaign_participants.findFirst({
    where: { id: referrerId, campaign_id: campaign.id },
    select: { id: true, email: true },
  });
  if (!referrer) return fail(400, "Invalid code parameter");
  if (referrer.id === known?.id || referrer.email.toLowerCase().trim() === email) {
    return fail(400, "Participants can't refer themselves");
  }
  if (!SALE_REWARD_TYPES.has(campaign.reward_type)) {
    return fail(
      400,
      "Sales can earn a coupon, message, token or cash reward. Change this campaign's reward first.",
    );
  }
  const config = await prisma.campaign_reward.findFirst({ where: { campaign_id: campaign.id } });
  if (!config) return fail(400, "This campaign has no reward set up");
  if (!known) {
    const cap = await assertCanAcceptParticipant(campaign.url_id, { email });
    if (!cap.ok) return fail(403, programNotLiveMessage(), "NOT_LIVE");
  }

  // Save the order first, on its own. Of two identical calls only one gets
  // past the unique key; the other picks up the same order below.
  let saleId: number;
  let repeated = false;
  try {
    const sale = await prisma.campaign_sales.create({
      data: {
        campaign_id: campaign.id,
        order_id: orderId,
        referrer_id: referrer.id,
        amount,
        currency,
      },
    });
    saleId = sale.id;
  } catch (error) {
    if ((error as { code?: string } | null)?.code !== "P2002") throw error;
    const first = await prisma.campaign_sales.findUniqueOrThrow({
      where: { campaign_id_order_id: { campaign_id: campaign.id, order_id: orderId } },
    });
    saleId = first.id;
    repeated = true;
  }

  return settleSale(memberId, campaign, saleId, buyer, repeated, share?.socialType);
}

type SaleRow = { id: number; reward_id: number | null; buyer_id: number | null; created_at: Date };

/**
 * Give the reward for a saved order, once. Safe to call again: it finishes an
 * order that stopped halfway, and does nothing for one that's done.
 *
 * Participants, coupons and rewards are MyISAM tables: each write there is
 * final at once and nothing rolls back. So the order row (InnoDB) is what's
 * locked, and a reward given just before a crash is found again, not repeated.
 */
async function settleSale(
  memberId: number,
  campaign: member_campaigns,
  saleId: number,
  buyer: { email: string; name: string },
  repeated: boolean,
  shareSocial?: number,
): Promise<SaleResult> {
  const sale = await prisma.campaign_sales.findUniqueOrThrow({ where: { id: saleId } });
  const orderId = sale.order_id;
  const referrerId = sale.referrer_id;
  const done = (buyerId: number | null, rewardId: number | null): SaleResult => ({
    ok: true,
    created: false,
    message: "This order was already recorded",
    duplicate: true,
    orderId,
    referrerId,
    buyerId,
    reward: null,
    rewardId,
  });
  if (sale.reward_id !== null) return done(sale.buyer_id, sale.reward_id);

  const config = await prisma.campaign_reward.findFirst({ where: { campaign_id: campaign.id } });
  if (!config) return fail(400, "This campaign has no reward set up");

  let newBuyer: campaign_participants | null = null;
  const outcome = await prisma.$transaction(async (tx) => {
    // Every order of this referrer, locked until we finish.
    const rows = await tx.$queryRaw<SaleRow[]>`
      SELECT id, reward_id, buyer_id, created_at FROM campaign_sales
      WHERE referrer_id = ${referrerId} FOR UPDATE`;
    const row = rows.find((r) => r.id === saleId);
    if (!row) throw new Error(`Sale ${saleId} is gone`);
    if (row.reward_id !== null) return { buyerId: row.buyer_id, rewardId: row.reward_id };

    let person = await tx.campaign_participants.findFirst({
      where: { campaign_id: campaign.id, email: buyer.email },
      orderBy: { id: "asc" },
    });
    const social = shareSocial || person?.invited_social || SHARE_SOCIAL_DIRECT;
    if (!person) {
      person = await tx.campaign_participants.create({
        data: {
          campaign_id: campaign.id,
          email: buyer.email,
          name: buyer.name || buyer.email.split("@")[0].slice(0, 100),
          invited_by: referrerId,
          invited_social: social,
        },
      });
      newBuyer = person;
    } else if (person.invited_by === null && person.id !== referrerId) {
      await tx.campaign_participants.update({
        where: { id: person.id },
        data: { invited_by: referrerId, invited_social: social },
      });
    }

    if (repeated) {
      const used = rows.flatMap((r) => (r.reward_id === null ? [] : [r.reward_id]));
      const given = await tx.participants_rewards.findFirst({
        where: {
          campaign_id: campaign.id,
          participant_id: referrerId,
          date_sent: { gte: sale.created_at },
          ...(used.length > 0 ? { id: { notIn: used } } : {}),
        },
        orderBy: { id: "asc" },
      });
      if (given) {
        await tx.campaign_sales.update({
          where: { id: saleId },
          data: { reward_id: given.id, buyer_id: person.id },
        });
        return { buyerId: person.id, rewardId: given.id };
      }
    }

    const reward = await processReward(
      campaign.id,
      referrerId,
      campaign.reward_type,
      social,
      config,
      tx,
    );
    if (reward.type === "unknown") throw new Error(`Unknown reward type ${reward.rewardType}`);
    if (reward.type === "coupon" && !reward.code) return { noCoupons: true as const };
    const rewardId = reward.reward_id ?? null;
    await tx.campaign_sales.update({
      where: { id: saleId },
      data: { reward_id: rewardId, buyer_id: person.id },
    });
    return { buyerId: person.id, rewardId, reward };
  }, REWARD_TX);

  if (newBuyer) fireSignupSideEffects(memberId, newBuyer);
  if ("noCoupons" in outcome) {
    return fail(409, "No coupon codes left. Add codes, then send this order again.", "NO_COUPONS");
  }
  if (!outcome.reward) return done(outcome.buyerId, outcome.rewardId);

  await notifyParticipantReward(campaign, referrerId, {
    rewardId: outcome.rewardId ?? undefined,
    orderId,
  });
  return {
    ok: true,
    created: true,
    message: "Sale recorded",
    duplicate: false,
    orderId,
    referrerId,
    buyerId: outcome.buyerId,
    reward: outcome.reward,
    rewardId: outcome.rewardId,
  };
}
