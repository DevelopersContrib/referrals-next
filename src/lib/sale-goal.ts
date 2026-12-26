import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * "Every sale" campaigns. The goal_type column only knows visit and signup, so
 * the choice is a row in campaign_sale_goals and goal_type stays "signup".
 */

export type CampaignGoal = "visit" | "signup" | "sale";

/** What to store for a requested goal, or null when it isn't one we know. */
export function parseGoal(value: unknown): { goalType: "visit" | "signup"; sale: boolean } | null {
  if (value === "visit") return { goalType: "visit", sale: false };
  if (value === "signup") return { goalType: "signup", sale: false };
  if (value === "sale") return { goalType: "signup", sale: true };
  return null;
}

/** The tables are added separately from the code; until then no campaign is a sales one. */
export function isMissingTable(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  // P2010 is a raw query; 1146 is MySQL's "table doesn't exist".
  return e?.code === "P2021" || (e?.code === "P2010" && /\b1146\b/.test(e.message ?? ""));
}

export async function saleCampaignIds(campaignIds: number[]): Promise<Set<number>> {
  if (campaignIds.length === 0) return new Set();
  try {
    const rows = await prisma.campaign_sale_goals.findMany({
      where: { campaign_id: { in: campaignIds } },
      select: { campaign_id: true },
    });
    return new Set((rows ?? []).map((r) => r.campaign_id));
  } catch (error) {
    if (isMissingTable(error)) return new Set();
    throw error;
  }
}

export async function isSaleCampaign(campaignId: number): Promise<boolean> {
  return (await saleCampaignIds([campaignId])).has(campaignId);
}

export async function setSaleGoal(campaignId: number, sale: boolean) {
  if (sale) {
    await prisma.campaign_sale_goals.upsert({
      where: { campaign_id: campaignId },
      create: { campaign_id: campaignId },
      update: {},
    });
    return;
  }
  try {
    await prisma.campaign_sale_goals.deleteMany({ where: { campaign_id: campaignId } });
  } catch (error) {
    if (!isMissingTable(error)) throw error;
  }
}

/**
 * Create a campaign together with its goal. member_campaigns can't roll back,
 * so a sales campaign stays private until its goal is saved.
 */
export async function createCampaignWithGoal(
  data: Prisma.member_campaignsUncheckedCreateInput,
  sale: boolean,
) {
  if (!sale) return prisma.member_campaigns.create({ data });
  const draft = await prisma.member_campaigns.create({ data: { ...data, publish: "private" } });
  await setSaleGoal(draft.id, true);
  if (!data.publish || data.publish === "private") return draft;
  return prisma.member_campaigns.update({
    where: { id: draft.id },
    data: { publish: data.publish },
  });
}
