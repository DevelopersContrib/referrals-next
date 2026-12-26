import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  member_campaigns: { findFirst: vi.fn(), update: vi.fn() },
  member_urls: { findUnique: vi.fn() },
}));
const entitled = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({ prisma: db, withPoolParams: (url: string) => url }));
vi.mock("@/lib/member-subscription", () => ({
  isBrandGrowthEntitled: entitled,
  isVnocBrand: (b: { in_vnoc?: boolean | null; vnoc_id?: number | null }) =>
    Boolean(b.in_vnoc) || b.vnoc_id != null,
}));

import { publishCampaignGoLive } from "./campaign-live";

const ids = { memberId: 1, campaignId: 2, brandId: 3 };

describe("publishCampaignGoLive", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.member_campaigns.findFirst.mockResolvedValue({ id: 2, publish: "private" });
    entitled.mockResolvedValue(true);
  });

  it("keeps a paid campaign private until the site is verified", async () => {
    db.member_urls.findUnique.mockResolvedValue({ domain_verified_at: null, in_vnoc: false, vnoc_id: null });
    expect(await publishCampaignGoLive(ids)).toEqual({ ok: false, reason: "domain_unverified" });
    expect(db.member_campaigns.update).not.toHaveBeenCalled();
  });

  it("publishes once paid and verified", async () => {
    db.member_urls.findUnique.mockResolvedValue({ domain_verified_at: new Date(), in_vnoc: false, vnoc_id: null });
    expect(await publishCampaignGoLive(ids)).toEqual({ ok: true });
    expect(db.member_campaigns.update).toHaveBeenCalledOnce();
  });

  it("never publishes unpaid", async () => {
    entitled.mockResolvedValue(false);
    expect(await publishCampaignGoLive(ids)).toEqual({ ok: false, reason: "payment_required" });
    expect(db.member_campaigns.update).not.toHaveBeenCalled();
  });
});
