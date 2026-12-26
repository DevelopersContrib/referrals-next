import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  campaign_widget_impressions: { findFirst: vi.fn(), deleteMany: vi.fn() },
  campaign_widget_impressions_count: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db, withPoolParams: (url: string) => url }));

import { IMPRESSION_BATCH, campaignsWithViews, deleteImpressions } from "./widget-impressions";

describe("widget impressions cleanup", () => {
  beforeEach(() => vi.clearAllMocks());

  it("covers every id once, in bounded steps, for these campaigns only", async () => {
    db.campaign_widget_impressions.findFirst.mockResolvedValue({ id: IMPRESSION_BATCH * 2 + 1 });
    await deleteImpressions([5, 6]);
    expect(db.campaign_widget_impressions.deleteMany.mock.calls.map((c) => c[0].where)).toEqual(
      [0, 1, 2].map((i) => ({
        id: { gt: i * IMPRESSION_BATCH, lte: (i + 1) * IMPRESSION_BATCH },
        campaign_id: { in: [5, 6] },
      })),
    );
  });

  it("does not touch the table when there is nothing to delete", async () => {
    expect(await campaignsWithViews([])).toEqual([]);
    await deleteImpressions([]);
    expect(db.campaign_widget_impressions.findFirst).not.toHaveBeenCalled();
  });

  it("never throws, since the account is already gone by then", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.campaign_widget_impressions.findFirst.mockRejectedValue(new Error("down"));
    await expect(deleteImpressions([5])).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
