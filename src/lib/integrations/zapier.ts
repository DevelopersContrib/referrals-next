import type { IntegrationEvent, IntegrationResult } from "./base";
import { prisma } from "@/lib/prisma";
import { sendEvent } from "@/lib/webhooks";

/**
 * Zapier webhook helper for firing events to registered webhook URLs.
 */
export class ZapierIntegration {
  /**
   * Fire an event to a member's webhooks: the ones for this campaign, plus
   * the ones registered without a campaign, which cover the whole account.
   */
  static async fireEvent(
    memberId: number,
    event: IntegrationEvent,
    campaignId?: number
  ): Promise<IntegrationResult<{ sent: number; failed: number }>> {
    try {
      const where: Record<string, unknown> = { member_id: memberId };
      if (campaignId) {
        where.OR = [{ campaign_id: campaignId }, { campaign_id: null }];
      }

      const webhooks = await prisma.member_zapier.findMany({ where });

      if (webhooks.length === 0) {
        return { success: true, data: { sent: 0, failed: 0 } };
      }

      const { sent, failed } = await sendEvent(webhooks, event);
      return { success: true, data: { sent, failed } };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  /**
   * Fire a participant signup event
   */
  static async fireSignupEvent(
    memberId: number,
    participant: {
      id: number;
      email: string;
      name: string;
      campaign_id: number;
      date_signedup: Date;
    }
  ) {
    return this.fireEvent(
      memberId,
      {
        type: "participant.signup",
        timestamp: new Date().toISOString(),
        data: {
          participant_id: participant.id,
          email: participant.email,
          name: participant.name,
          campaign_id: participant.campaign_id,
          date_signedup: participant.date_signedup.toISOString(),
        },
      },
      participant.campaign_id
    );
  }

  /**
   * Fire a participant share event
   */
  static async fireShareEvent(
    memberId: number,
    share: {
      participant_id: number;
      campaign_id: number;
      social_type: number;
      url?: string;
    }
  ) {
    return this.fireEvent(
      memberId,
      {
        type: "participant.share",
        timestamp: new Date().toISOString(),
        data: {
          participant_id: share.participant_id,
          campaign_id: share.campaign_id,
          social_type: share.social_type,
          url: share.url || "",
        },
      },
      share.campaign_id
    );
  }

  /**
   * Fire a participant reward event
   */
  static async fireRewardEvent(
    memberId: number,
    reward: {
      participant_id: number;
      campaign_id: number;
      reward_type: number;
      coupon?: string;
      cash_value?: number;
      reward_id?: number;
      order_id?: string;
    }
  ) {
    return this.fireEvent(
      memberId,
      {
        type: "participant.reward",
        timestamp: new Date().toISOString(),
        data: {
          participant_id: reward.participant_id,
          campaign_id: reward.campaign_id,
          reward_type: reward.reward_type,
          coupon: reward.coupon || "",
          cash_value: reward.cash_value || 0,
          reward_id: reward.reward_id ?? null,
          order_id: reward.order_id ?? null,
        },
      },
      reward.campaign_id
    );
  }
}
