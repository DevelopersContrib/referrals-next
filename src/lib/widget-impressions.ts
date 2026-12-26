import { prisma } from "@/lib/prisma";

/** Ids per delete. Small enough that each table lock lasts well under a second. */
export const IMPRESSION_BATCH = 100_000;
const PAUSE_MS = 50;

/**
 * Which of these campaigns have any logged views. Call it before deleting the
 * campaign's campaign_widget_impressions_count row.
 */
export async function campaignsWithViews(campaignIds: number[]): Promise<number[]> {
  if (campaignIds.length === 0) return [];
  const rows = await prisma.campaign_widget_impressions_count.findMany({
    where: { campaign_id: { in: campaignIds } },
    select: { campaign_id: true },
  });
  return rows.map((r) => r.campaign_id);
}

/**
 * Delete the view log (visitor IPs and pages) of deleted campaigns.
 *
 * campaign_widget_impressions has millions of rows, no index on campaign_id and
 * locks as a whole, so one plain delete blocks every widget for half a minute.
 * This walks the primary key in short steps instead. Run it with after().
 */
export async function deleteImpressions(campaignIds: number[]): Promise<void> {
  if (campaignIds.length === 0) return;
  try {
    const last = await prisma.campaign_widget_impressions.findFirst({
      orderBy: { id: "desc" },
      select: { id: true },
    });
    for (let from = 0; from < (last?.id ?? 0); from += IMPRESSION_BATCH) {
      await prisma.campaign_widget_impressions.deleteMany({
        where: {
          id: { gt: from, lte: from + IMPRESSION_BATCH },
          campaign_id: { in: campaignIds },
        },
      });
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
  } catch (error) {
    console.error(`[widget-impressions] cleanup failed for campaigns ${campaignIds.slice(0, 20).join(",")}:`, error);
  }
}
