import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  type Brand = {
    id: number;
    url: string;
    domain: string;
    slug: string;
    member_id: number;
    vnoc_id: number | null;
    in_vnoc: boolean;
    referral_campaign_id: number | null;
    description: string | null;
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
    nextBrandId: 100,
    enforceUniqueVnocId: true,
  };

  const tx = {
    member_urls: {
      findUnique: async ({ where }: { where: { id: number } }) =>
        state.brands.find((b) => b.id === where.id) ?? null,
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
    },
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

  /* eslint-disable @typescript-eslint/no-explicit-any */
  const prisma = {
    member_urls: {
      findFirst: async (args: any) => {
        const where = args.where ?? {};
        const hasVnocIdNotNull = where.NOT && "vnoc_id" in where.NOT && where.NOT.vnoc_id === null;
        const hasOrDomains = Array.isArray(where.OR) && where.OR.length > 0;

        if (typeof where.id === "number" && !hasOrDomains) {
          return state.brands.find((b) => b.id === where.id) ?? null;
        }

        // findVnocBrand / winner check: { NOT: { vnoc_id: null }, OR: [{ domain }...] }
        if (hasVnocIdNotNull && hasOrDomains) {
          const domains = where.OR.map((o: any) => o.domain);
          const ltId = typeof where.id?.lt === "number" ? where.id.lt : null;
          const matches = state.brands.filter(
            (b) =>
              b.vnoc_id != null &&
              domains.includes(b.domain) &&
              (ltId == null || b.id < ltId),
          );
          if (args.orderBy?.id === "asc") {
            matches.sort((a, b) => a.id - b.id);
          } else if (args.orderBy?.id === "desc") {
            matches.sort((a, b) => b.id - a.id);
          }
          return matches[0] ?? null;
        }

        // findVnocOwnerMemberId: { NOT: { vnoc_id: null }, in_vnoc: true }
        if (hasVnocIdNotNull && where.in_vnoc === true) {
          return state.brands.find((b) => b.vnoc_id != null && b.in_vnoc) ?? null;
        }

        // findUnlinkedBrand: { vnoc_id: null, OR: [{ domain }...] }
        if (where.vnoc_id === null && hasOrDomains) {
          const domains = where.OR.map((o: any) => o.domain);
          const matches = state.brands.filter(
            (b) => b.vnoc_id == null && domains.includes(b.domain),
          );
          if (args.orderBy?.id === "asc") {
            matches.sort((a, b) => a.id - b.id);
          }
          return matches[0] ?? null;
        }

        // OR-based domain lookup
        if (hasOrDomains) {
          const domains = where.OR.map((o: any) => o.domain);
          return state.brands.find((b) => domains.includes(b.domain)) ?? null;
        }
        return null;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: number; vnoc_id: null };
        data: { vnoc_id?: number | null; in_vnoc?: boolean };
      }) => {
        const brand = state.brands.find(
          (b) => b.id === where.id && b.vnoc_id == null,
        );
        if (!brand) return { count: 0 };
        if (
          state.enforceUniqueVnocId &&
          data.vnoc_id != null &&
          state.brands.some((b) => b.id !== brand.id && b.vnoc_id === data.vnoc_id)
        ) {
          const err = Object.assign(
            new Error("Unique constraint failed on the constraint: `uniq_member_urls_vnoc_id`"),
            { code: "P2002" },
          );
          throw err;
        }
        if (data.vnoc_id !== undefined) brand.vnoc_id = data.vnoc_id;
        if (data.in_vnoc !== undefined) brand.in_vnoc = data.in_vnoc;
        return { count: 1 };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: { vnoc_id?: number | null; in_vnoc?: boolean };
      }) => {
        const brand = state.brands.find((b) => b.id === where.id);
        if (!brand) throw new Error("brand missing");
        if (
          state.enforceUniqueVnocId &&
          data.vnoc_id != null &&
          state.brands.some((b) => b.id !== brand.id && b.vnoc_id === data.vnoc_id)
        ) {
          const err = Object.assign(
            new Error("Unique constraint failed on the constraint: `uniq_member_urls_vnoc_id`"),
            { code: "P2002" },
          );
          throw err;
        }
        if (data.vnoc_id !== undefined) brand.vnoc_id = data.vnoc_id;
        if (data.in_vnoc !== undefined) brand.in_vnoc = data.in_vnoc;
        return brand;
      },
      create: async ({ data }: { data: any }) => {
        if (
          state.enforceUniqueVnocId &&
          data.vnoc_id != null &&
          state.brands.some((b) => b.vnoc_id === data.vnoc_id)
        ) {
          const err = Object.assign(
            new Error("Unique constraint failed on the constraint: `uniq_member_urls_vnoc_id`"),
            { code: "P2002" },
          );
          throw err;
        }
        const row: Brand = {
          id: state.nextBrandId++,
          url: data.url ?? "",
          domain: data.domain ?? "",
          slug: data.slug ?? "",
          member_id: data.member_id ?? 0,
          vnoc_id: data.vnoc_id ?? null,
          in_vnoc: data.in_vnoc ?? false,
          referral_campaign_id: data.referral_campaign_id ?? null,
          description: data.description ?? null,
        };
        state.brands.push(row);
        return row;
      },
      deleteMany: async ({ where }: { where: any }) => {
        const before = state.brands.length;
        state.brands = state.brands.filter((b) => {
          if (where.id != null && b.id !== where.id) return true;
          if ("referral_campaign_id" in where && b.referral_campaign_id !== where.referral_campaign_id) {
            return true;
          }
          return false;
        });
        return { count: before - state.brands.length };
      },
    },
    $transaction: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx),
  };
  /* eslint-enable @typescript-eslint/no-explicit-any */

  return { state, prisma, tx };
});

vi.mock("@/lib/prisma", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/prisma")>();
  return { ...actual, prisma: db.prisma };
});

vi.mock("@/lib/vnoc-external-api", () => ({
  lookupVnocExternalApi: async () => ({ matched: false, vnocDomainId: null, name: null, description: null }),
}));

const {
  createNetworkCampaign,
  findOrCreateVnocBrand,
  networkReferralLinkFormat,
  NETWORK_DEFAULT_TOKEN_AMOUNT,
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
    db.state.nextBrandId = 100;
    process.env.NEXT_PUBLIC_APP_URL = "https://www.referrals.com";
  });

  it("returns 404-shaped result for a non-VNOC domain and creates nothing", async () => {
    db.state.brands.push({
      id: 1,
      url: "https://example.com",
      domain: "example.com",
      slug: "example-com",
      member_id: 9,
      vnoc_id: null,
      in_vnoc: false,
      referral_campaign_id: null,
      description: null,
    });
    const r = await createNetworkCampaign(
      { domain: "example.com", brand: "Example", offer: "$99 audit" },
      { externalLookup: async () => ({ matched: false, vnocDomainId: null, name: null, description: null }) },
    );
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
      url: "https://handyman.com",
      domain: "handyman.com",
      slug: "handyman-com",
      member_id: 36,
      vnoc_id: 10231,
      in_vnoc: true,
      referral_campaign_id: null,
      description: null,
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
    const primary = db.state.campaigns.find(
      (c) => c.id === db.state.brands[0].referral_campaign_id,
    );
    expect(primary?.id).toBe(r.campaign_id);
  });

  it("second call returns the same campaign with created:false", async () => {
    db.state.brands.push({
      id: 10,
      url: "https://handyman.com",
      domain: "handyman.com",
      slug: "handyman-com",
      member_id: 36,
      vnoc_id: 10231,
      in_vnoc: true,
      referral_campaign_id: null,
      description: null,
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
      url: "https://handyman.com",
      domain: "handyman.com",
      slug: "handyman-com",
      member_id: 36,
      vnoc_id: 10231,
      in_vnoc: true,
      referral_campaign_id: null,
      description: null,
    });

    let updateCalls = 0;
    const originalUpdate = db.tx.member_urls.updateMany;
    db.tx.member_urls.updateMany = async (args) => {
      updateCalls += 1;
      if (updateCalls === 1) {
        return originalUpdate(args);
      }
      return { count: 0 };
    };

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
    expect(db.state.campaigns).toHaveLength(1);
    expect(db.state.brands[0].referral_campaign_id).toBe(ra.campaign_id);

    db.tx.member_urls.updateMany = originalUpdate;
  });
});

describe("createNetworkCampaign — VNOC auto-add", () => {
  beforeEach(() => {
    db.state.brands = [];
    db.state.campaigns = [];
    db.state.rewards = [];
    db.state.widgets = [];
    db.state.nextCampaignId = 1000;
    db.state.nextBrandId = 100;
    process.env.NEXT_PUBLIC_APP_URL = "https://www.referrals.com";
  });

  it("auto-creates a brand row + campaign when VNOC API confirms the domain", async () => {
    // Seed an existing VNOC brand so findVnocOwnerMemberId can find the owner
    db.state.brands.push({
      id: 1,
      url: "https://handyman.com",
      domain: "handyman.com",
      slug: "handyman-com",
      member_id: 36,
      vnoc_id: 10231,
      in_vnoc: true,
      referral_campaign_id: 500,
      description: null,
    });

    const r = await createNetworkCampaign(
      {
        domain: "mortgagerefi.com",
        brand: "MortgageRefi.com",
        offer: "Refer friends and earn rewards.",
      },
      {
        externalLookup: async () => ({
          matched: true,
          vnocDomainId: 16537,
          name: "MortgageRefi.com",
          description: "Mortgage refinancing",
        }),
      },
    );

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.created).toBe(true);
    expect(r.domain).toBe("mortgagerefi.com");

    // The brand row was auto-created
    const newBrand = db.state.brands.find((b) => b.domain === "mortgagerefi.com");
    expect(newBrand).toBeDefined();
    expect(newBrand!.vnoc_id).toBe(16537);
    expect(newBrand!.in_vnoc).toBe(true);
    expect(newBrand!.member_id).toBe(36);

    // A campaign was created and linked
    expect(db.state.campaigns).toHaveLength(1);
    expect(newBrand!.referral_campaign_id).toBe(r.campaign_id);

    // Refer link format is correct
    expect(r.referral_link_format).toBe("https://www.referrals.com/go?ref=mortgagerefi.com&url=");
  });

  it("returns 'no VNOC brand' when VNOC API says domain is not in portfolio", async () => {
    db.state.brands.push({
      id: 1,
      url: "https://handyman.com",
      domain: "handyman.com",
      slug: "handyman-com",
      member_id: 36,
      vnoc_id: 10231,
      in_vnoc: true,
      referral_campaign_id: 500,
      description: null,
    });

    const r = await createNetworkCampaign(
      {
        domain: "notinvnoc.com",
        brand: "NotInVnoc",
        offer: "Some offer",
      },
      {
        externalLookup: async () => ({
          matched: false,
          vnocDomainId: null,
          name: null,
          description: null,
        }),
      },
    );

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("no VNOC brand");
    expect(db.state.brands).toHaveLength(1); // only the seed brand
  });

  it("returns 'no VNOC brand' when no VNOC owner exists in DB", async () => {
    // No brands at all — findVnocOwnerMemberId returns null
    const r = await createNetworkCampaign(
      {
        domain: "mortgageiq.com",
        brand: "MortgageIQ.com",
        offer: "Some offer",
      },
      {
        externalLookup: async () => ({
          matched: true,
          vnocDomainId: 20599,
          name: "MortgageIQ.com",
          description: null,
        }),
      },
    );

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("no VNOC brand");
  });
});

describe("findOrCreateVnocBrand — concurrency", () => {
  beforeEach(() => {
    db.state.brands = [
      {
        id: 1,
        url: "https://handyman.com",
        domain: "handyman.com",
        slug: "handyman-com",
        member_id: 36,
        vnoc_id: 10231,
        in_vnoc: true,
        referral_campaign_id: 500,
        description: null,
      },
    ];
    db.state.campaigns = [];
    db.state.rewards = [];
    db.state.widgets = [];
    db.state.nextCampaignId = 1000;
    db.state.nextBrandId = 100;
    db.state.enforceUniqueVnocId = true;
  });

  function synchronizedLookup(vnocDomainId: number) {
    let arrived = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    return async () => {
      arrived += 1;
      if (arrived === 2) release();
      await gate;
      return {
        matched: true,
        vnocDomainId,
        name: "MortgageRefi.com",
        description: "Mortgage refinancing",
      };
    };
  }

  it("handles P2002 unique-constraint races by refetching the winning row", async () => {
    db.state.enforceUniqueVnocId = true;

    const origCreate = db.prisma.member_urls.create;
    let enteredCreate = 0;
    let releaseCreates!: () => void;
    const createGate = new Promise<void>((resolve) => {
      releaseCreates = resolve;
    });
    db.prisma.member_urls.create = async (args) => {
      enteredCreate += 1;
      if (enteredCreate === 2) releaseCreates();
      await createGate;
      return origCreate(args);
    };

    try {
      const lookup = synchronizedLookup(16537);
      const [a, b] = await Promise.all([
        findOrCreateVnocBrand("mortgagerefi.com", "MortgageRefi", lookup),
        findOrCreateVnocBrand("mortgagerefi.com", "MortgageRefi", lookup),
      ]);

      expect(a).not.toBeNull();
      expect(b).not.toBeNull();
      expect(a!.id).toBe(b!.id);
      expect(
        db.state.brands.filter((row) => row.domain === "mortgagerefi.com"),
      ).toHaveLength(1);
    } finally {
      db.prisma.member_urls.create = origCreate;
    }
  });

  it("claims an existing unlinked row instead of inserting a duplicate", async () => {
    db.state.brands.push({
      id: 37800,
      url: "https://mortgagerefi.com",
      domain: "mortgagerefi.com",
      slug: "mortgagerefi-com",
      member_id: 36,
      vnoc_id: null,
      in_vnoc: false,
      referral_campaign_id: null,
      description: null,
    });

    const row = await findOrCreateVnocBrand(
      "mortgagerefi.com",
      "MortgageRefi.com",
      async () => ({
        matched: true,
        vnocDomainId: 982,
        name: "MortgageRefi.com",
        description: null,
      }),
    );

    expect(row).not.toBeNull();
    expect(row!.id).toBe(37800);
    expect(row!.vnoc_id).toBe(982);
    expect(
      db.state.brands.filter((b) => b.domain === "mortgagerefi.com"),
    ).toHaveLength(1);
    expect(db.state.brands.find((b) => b.id === 37800)?.in_vnoc).toBe(true);
  });

  it("rethrows non-P2002 errors from member_urls.create", async () => {
    const origCreate = db.prisma.member_urls.create;
    db.prisma.member_urls.create = async () => {
      throw new Error("connection lost");
    };

    try {
      await expect(
        findOrCreateVnocBrand("mortgagerefi.com", "MortgageRefi", async () => ({
          matched: true,
          vnocDomainId: 16537,
          name: "MortgageRefi",
          description: null,
        })),
      ).rejects.toThrow("connection lost");
    } finally {
      db.prisma.member_urls.create = origCreate;
    }
  });
});
