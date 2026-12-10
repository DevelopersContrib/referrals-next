import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  type Brand = {
    id: number;
    domain: string;
    member_id: number;
    vnoc_id: number | null;
    referral_campaign_id: number | null;
  };
  type Campaign = {
    id: number;
    url_id: number;
    member_id: number;
    name: string;
    reward_type: number;
    type_id: number;
    publish: string;
    campaign_entry_message: string | null;
  };

  const state = {
    brands: [] as Brand[],
    campaigns: [] as Campaign[],
    rewards: [] as { campaign_id: number; token_symbol: string | null; token_amount: string | null }[],
    widgets: [] as { campaign_id: number }[],
    nextCampaignId: 1000,
    nextBrandId: 500,
  };

  function findVnocRow(where: {
    NOT?: { vnoc_id: null };
    OR?: { domain: string }[];
  }) {
    const vnoc = state.brands.filter((b) => b.vnoc_id != null);
    if (where.OR?.length) {
      const domains = where.OR.map((o) => o.domain);
      return vnoc.find((b) => domains.includes(b.domain)) ?? null;
    }
    return vnoc.slice().sort((a, b) => a.id - b.id)[0] ?? null;
  }

  const memberUrls = {
    findFirst: async ({
      where,
    }: {
      where: {
        NOT?: { vnoc_id: null };
        OR?: { domain: string }[];
      };
    }) => findVnocRow(where),
    findUnique: async ({ where }: { where: { id: number } }) =>
      state.brands.find((b) => b.id === where.id) ?? null,
    create: async ({
      data,
    }: {
      data: {
        domain: string;
        member_id: number;
        vnoc_id: number;
        url?: string;
        in_vnoc?: boolean;
        description?: string | null;
      };
    }) => {
      const row: Brand = {
        id: state.nextBrandId++,
        domain: data.domain,
        member_id: data.member_id,
        vnoc_id: data.vnoc_id,
        referral_campaign_id: null,
      };
      state.brands.push(row);
      return row;
    },
    updateMany: async ({
        where,
        data,
      }: {
        where: { id: number; referral_campaign_id: null };
        data: { referral_campaign_id: number };
      }) => {
        const brand = state.brands.find(
          (b) => b.id === where.id && b.referral_campaign_id == null,
        );
        if (!brand) return { count: 0 };
        brand.referral_campaign_id = data.referral_campaign_id;
        return { count: 1 };
      },
  };

  const tx = {
    member_urls: memberUrls,
    member_campaigns: {
      create: async ({ data }: { data: Omit<Campaign, "id"> }) => {
        const row = { ...data, id: state.nextCampaignId++ };
        state.campaigns.push(row);
        return row;
      },
      delete: async ({ where }: { where: { id: number } }) => {
        state.campaigns = state.campaigns.filter((c) => c.id !== where.id);
        return { id: where.id };
      },
    },
    campaign_reward: {
      create: async ({
        data,
      }: {
        data: {
          campaign_id: number;
          token_symbol: string | null;
          token_amount: string | null;
        };
      }) => {
        state.rewards.push(data);
        return data;
      },
      deleteMany: async ({ where }: { where: { campaign_id: number } }) => {
        state.rewards = state.rewards.filter((r) => r.campaign_id !== where.campaign_id);
        return { count: 1 };
      },
    },
    campaign_widget: {
      create: async ({ data }: { data: { campaign_id: number } }) => {
        state.widgets.push(data);
        return data;
      },
      deleteMany: async ({ where }: { where: { campaign_id: number } }) => {
        state.widgets = state.widgets.filter((w) => w.campaign_id !== where.campaign_id);
        return { count: 1 };
      },
    },
  };

  const prisma = {
    member_urls: memberUrls,
    $transaction: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx),
  };

  return { state, prisma, tx };
});

vi.mock("@/lib/prisma", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/prisma")>();
  return { ...actual, prisma: db.prisma };
});

const {
  createNetworkCampaign,
  networkReferralLinkFormat,
  NETWORK_DEFAULT_TOKEN_AMOUNT,
  vnocDomainIdFromTruth,
  lookupVnocDomainIdFromApi,
} = await import("./network-campaign");
const { networkKeyMatches, authenticateNetworkWriteKeyOnly } = await import(
  "./network-auth"
);

describe("networkKeyMatches / write-only auth", () => {
  beforeEach(() => {
    delete process.env.NETWORK_WRITE_KEY;
    delete process.env.NETWORK_READ_KEY;
  });

  it("rejects wrong or missing keys", () => {
    process.env.NETWORK_WRITE_KEY = "write-secret";
    expect(authenticateNetworkWriteKeyOnly(null)).toBe(false);
    expect(authenticateNetworkWriteKeyOnly("")).toBe(false);
    expect(authenticateNetworkWriteKeyOnly("nope")).toBe(false);
    expect(networkKeyMatches("write-secret", "write-secret")).toBe(true);
    expect(authenticateNetworkWriteKeyOnly("write-secret")).toBe(true);
  });

  it("does not accept NETWORK_READ_KEY for write-only auth", () => {
    process.env.NETWORK_WRITE_KEY = "write-secret";
    process.env.NETWORK_READ_KEY = "read-secret";
    expect(authenticateNetworkWriteKeyOnly("read-secret")).toBe(false);
  });
});

describe("createNetworkCampaign", () => {
  beforeEach(() => {
    db.state.brands = [];
    db.state.campaigns = [];
    db.state.rewards = [];
    db.state.widgets = [];
    db.state.nextCampaignId = 1000;
    db.state.nextBrandId = 500;
    process.env.NEXT_PUBLIC_APP_URL = "https://www.referrals.com";
    delete process.env.VNOC_API_URL;
    delete process.env.VNOC_EXTERNAL_API_KEY;
    delete process.env.VNOC_API_KEY;
  });

  it("returns 404-shaped result for a non-VNOC domain and creates nothing", async () => {
    db.state.brands.push({
      id: 1,
      domain: "example.com",
      member_id: 9,
      vnoc_id: null,
      referral_campaign_id: null,
    });
    const r = await createNetworkCampaign({
      domain: "example.com",
      brand: "Example",
      offer: "$99 audit",
    });
    expect(r).toEqual({
      ok: false,
      found: false,
      reason: "no VNOC brand",
      domain: "example.com",
    });
    expect(db.state.campaigns).toHaveLength(0);
  });

  it("creates one campaign and sets the primary on first call", async () => {
    db.state.brands.push({
      id: 10,
      domain: "handyman.com",
      member_id: 36,
      vnoc_id: 10231,
      referral_campaign_id: null,
    });
    const r = await createNetworkCampaign({
      domain: "handyman.com",
      brand: "Handyman.com",
      offer: "$50 booking credit",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.created).toBe(true);
    expect(r.campaign_id).toBe(1000);
    expect(db.state.brands[0].referral_campaign_id).toBe(1000);
    expect(db.state.campaigns).toHaveLength(1);
    expect(db.state.campaigns[0].publish).toBe("public");
    expect(db.state.campaigns[0].name).toBe("Handyman.com referrals");
    expect(db.state.rewards[0].token_amount).toBe(NETWORK_DEFAULT_TOKEN_AMOUNT);
    expect(r.referral_link_format).toBe(
      networkReferralLinkFormat("handyman.com"),
    );
    // Mirrors GET /api/v1/network/referrals primary flag
    const primary = db.state.campaigns.find(
      (c) => c.id === db.state.brands[0].referral_campaign_id,
    );
    expect(primary?.id).toBe(r.campaign_id);
  });

  it("second call returns the same campaign with created:false", async () => {
    db.state.brands.push({
      id: 10,
      domain: "handyman.com",
      member_id: 36,
      vnoc_id: 10231,
      referral_campaign_id: null,
    });
    const first = await createNetworkCampaign({
      domain: "handyman.com",
      brand: "Handyman.com",
      offer: "$50 booking credit",
    });
    const second = await createNetworkCampaign({
      domain: "handyman.com",
      brand: "Handyman.com",
      offer: "$50 booking credit",
    });
    expect(first.ok && first.created).toBe(true);
    expect(second.ok && !second.created).toBe(true);
    if (first.ok && second.ok) {
      expect(second.campaign_id).toBe(first.campaign_id);
    }
    expect(db.state.campaigns).toHaveLength(1);
  });

  it("two parallel calls collapse to one campaign", async () => {
    db.state.brands.push({
      id: 10,
      domain: "handyman.com",
      member_id: 36,
      vnoc_id: 10231,
      referral_campaign_id: null,
    });

    // Simulate a race: first updateMany wins; second sees referral_campaign_id set.
    let updateCalls = 0;
    const originalUpdate = db.tx.member_urls.updateMany;
    db.tx.member_urls.updateMany = async (args) => {
      updateCalls += 1;
      if (updateCalls === 1) {
        return originalUpdate(args);
      }
      // Loser: primary already set by winner
      return { count: 0 };
    };

    // Pre-create a "winner" campaign id path by running two sequential creates
    // with the mocked second updateMany failure — exercises orphan cleanup.
    const a = createNetworkCampaign({
      domain: "handyman.com",
      brand: "Handyman.com",
      offer: "Offer A",
    });
    const b = createNetworkCampaign({
      domain: "handyman.com",
      brand: "Handyman.com",
      offer: "Offer B",
    });
    const [ra, rb] = await Promise.all([a, b]);

    expect(ra.ok && rb.ok).toBe(true);
    if (!ra.ok || !rb.ok) return;
    expect(ra.campaign_id).toBe(rb.campaign_id);
    expect([ra.created, rb.created].filter(Boolean).length).toBe(1);
    // Winner kept; loser cleaned up → only one campaign row
    expect(db.state.campaigns).toHaveLength(1);
    expect(db.state.brands[0].referral_campaign_id).toBe(ra.campaign_id);

    db.tx.member_urls.updateMany = originalUpdate;
  });

  it("lazy-creates a VNOC brand from truth lookup then creates the campaign", async () => {
    db.state.brands.push({
      id: 10,
      domain: "handyman.com",
      member_id: 36,
      vnoc_id: 10231,
      referral_campaign_id: 77,
    });
    const r = await createNetworkCampaign(
      {
        domain: "mortgagerefi.com",
        brand: "MortgageRefi",
        offer: "$5 in tokens",
      },
      { vnocTruthLookup: async () => 16537 },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.created).toBe(true);
    expect(r.domain).toBe("mortgagerefi.com");
    const createdBrand = db.state.brands.find((b) => b.domain === "mortgagerefi.com");
    expect(createdBrand).toMatchObject({
      vnoc_id: 16537,
      member_id: 36,
      referral_campaign_id: r.campaign_id,
    });
    expect(db.state.campaigns).toHaveLength(1);
    expect(db.state.campaigns[0].url_id).toBe(createdBrand?.id);
    expect(db.state.campaigns[0].member_id).toBe(36);
    expect(r.brand_id).toBe(createdBrand?.id);
  });

  it("returns no VNOC brand and creates nothing when truth lookup misses or is unreachable", async () => {
    db.state.brands.push({
      id: 10,
      domain: "handyman.com",
      member_id: 36,
      vnoc_id: 10231,
      referral_campaign_id: 77,
    });
    const missing = await createNetworkCampaign(
      {
        domain: "not-a-vnoc.test",
        brand: "Nope",
        offer: "x",
      },
      { vnocTruthLookup: async () => null },
    );
    expect(missing).toEqual({
      ok: false,
      found: false,
      reason: "no VNOC brand",
      domain: "not-a-vnoc.test",
    });
    expect(db.state.brands).toHaveLength(1);
    expect(db.state.campaigns).toHaveLength(0);

    const unreachable = await createNetworkCampaign({
      domain: "mortgageiq.com",
      brand: "MortgageIQ",
      offer: "x",
    });
    expect(unreachable).toEqual({
      ok: false,
      found: false,
      reason: "no VNOC brand",
      domain: "mortgageiq.com",
    });
    expect(db.state.brands).toHaveLength(1);
    expect(db.state.campaigns).toHaveLength(0);
  });
});

describe("vnocDomainIdFromTruth / lookupVnocDomainIdFromApi", () => {
  it("reads registry.domain_id from a truth payload", () => {
    expect(
      vnocDomainIdFromTruth({ registry: { found: true, domain_id: 20599 } }),
    ).toBe(20599);
    expect(vnocDomainIdFromTruth({ registry: { found: false, domain_id: 1 } })).toBeNull();
    expect(vnocDomainIdFromTruth({ error: "Domain not found" })).toBeNull();
  });

  it("returns null when the API is unconfigured, 404, or throws", async () => {
    delete process.env.VNOC_API_URL;
    delete process.env.VNOC_EXTERNAL_API_KEY;
    expect(await lookupVnocDomainIdFromApi("mortgagerefi.com")).toBeNull();

    process.env.VNOC_API_URL = "https://api.vnoc.com";
    process.env.VNOC_EXTERNAL_API_KEY = "secret";

    const notFound = async () =>
      ({
        ok: false,
        status: 404,
        json: async () => ({ error: "Domain not found: mortgagerefi.com" }),
      }) as Response;
    expect(await lookupVnocDomainIdFromApi("mortgagerefi.com", notFound as typeof fetch)).toBeNull();

    const boom = async () => {
      throw new Error("network down");
    };
    expect(await lookupVnocDomainIdFromApi("mortgagerefi.com", boom as typeof fetch)).toBeNull();

    const ok = async (url: string | URL, init?: RequestInit) => {
      expect(String(url)).toBe(
        "https://api.vnoc.com/api/v1/mcp/domains/truth?domain=mortgagerefi.com",
      );
      expect((init?.headers as Record<string, string>)["x-api-key"]).toBe("secret");
      return {
        ok: true,
        status: 200,
        json: async () => ({ registry: { found: true, domain_id: 16537 } }),
      } as Response;
    };
    expect(await lookupVnocDomainIdFromApi("mortgagerefi.com", ok as typeof fetch)).toBe(16537);
  });
});
