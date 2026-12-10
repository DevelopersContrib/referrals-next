import { prisma } from "@/lib/prisma";
import { normalizeDomain } from "@/lib/domain-brand";
import { newBrandVerifyFields } from "@/lib/domain-verify";

/**
 * Network campaign defaults.
 *
 * Reward: platform referral credits already use reward_type 4 + ADAO
 * (`src/app/api/auth/register/route.ts`, `src/lib/auth.ts`). The network
 * domain-to-domain product copy documents that as a $5 token
 * (`src/app/api/domain-refer/route.ts` comment, `/refer` page).
 * We reuse that same type/symbol and the documented $5 amount — not a new
 * reward family.
 */
export const NETWORK_DEFAULT_REWARD_TYPE = 4;
export const NETWORK_DEFAULT_TOKEN_SYMBOL = "ADAO";
export const NETWORK_DEFAULT_TOKEN_AMOUNT = "5";

/** Invite For Perks — signup-goal campaigns used across network brands. */
export const NETWORK_DEFAULT_TYPE_ID = 2;

/**
 * Real VNOC-owned campaigns in this DB are overwhelmingly `public`
 * (sampled recent rows: public ≫ private). Network brands are ours, so new
 * network campaigns publish public like those rows.
 */
export const NETWORK_DEFAULT_PUBLISH = "public" as const;

export type CreateNetworkCampaignInput = {
  domain: string;
  brand: string;
  offer: string;
  /** Optional override for the token amount (defaults to NETWORK_DEFAULT_TOKEN_AMOUNT). */
  reward?: string | null;
};

export type CreateNetworkCampaignResult =
  | {
      ok: true;
      created: boolean;
      domain: string;
      brand: string;
      campaign_id: number;
      referral_link_format: string;
      brand_id: number;
    }
  | { ok: false; found: false; reason: "no VNOC brand"; domain: string }
  | { ok: false; reason: "validation"; error: string };

function appOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    "https://www.referrals.com"
  ).replace(/\/$/, "");
}

/**
 * Link format that credits this brand's primary campaign.
 * `/go?ref=<domain>&url=<dest>` (see `networkSignupHref` in network-sites.ts
 * and `goReferralRedirect`): when dest is on referrals.com, the referrer domain
 * is enrolled in `brand.referral_campaign_id` (else signup campaign 77).
 * `/api/click` also attributes beacons to that same primary campaign id.
 */
export function networkReferralLinkFormat(domain: string): string {
  const d = normalizeDomain(domain);
  return `${appOrigin()}/go?ref=${encodeURIComponent(d)}&url=`;
}

function parseRewardAmount(raw: string | null | undefined): string {
  if (!raw?.trim()) return NETWORK_DEFAULT_TOKEN_AMOUNT;
  const t = raw.trim();
  const m = t.match(/(\d+(?:\.\d+)?)/);
  return m ? m[1] : NETWORK_DEFAULT_TOKEN_AMOUNT;
}

type VnocBrandRow = {
  id: number;
  domain: string;
  member_id: number;
  vnoc_id: number | null;
  referral_campaign_id: number | null;
};

type BrandDb = {
  member_urls: {
    findFirst: (args: {
      where: unknown;
      orderBy?: unknown;
      select?: unknown;
    }) => Promise<VnocBrandRow | { member_id: number } | null>;
    create: (args: { data: Record<string, unknown> }) => Promise<VnocBrandRow>;
  };
};

const VNOC_BRAND_SELECT = {
  id: true,
  domain: true,
  member_id: true,
  vnoc_id: true,
  referral_campaign_id: true,
} as const;

async function findVnocBrand(
  db: BrandDb,
  domain: string,
): Promise<VnocBrandRow | null> {
  const row = await db.member_urls.findFirst({
    where: {
      NOT: { vnoc_id: null },
      OR: [{ domain }, { domain: `www.${domain}` }],
    },
    orderBy: { date_added: "desc" },
    select: VNOC_BRAND_SELECT,
  });
  return (row as VnocBrandRow | null) ?? null;
}

/** Same account that already owns imported VNOC brands. */
async function findVnocOwnerMemberId(db: BrandDb): Promise<number | null> {
  const row = await db.member_urls.findFirst({
    where: { NOT: { vnoc_id: null } },
    orderBy: { id: "asc" },
    select: { member_id: true },
  });
  return row && "member_id" in row ? row.member_id : null;
}

function positiveInt(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Pull a VNOC domain id out of GET /api/v1/mcp/domains/truth. */
export function vnocDomainIdFromTruth(body: unknown): number | null {
  if (!body || typeof body !== "object") return null;
  const o = body as Record<string, unknown>;
  const registry =
    o.registry && typeof o.registry === "object"
      ? (o.registry as Record<string, unknown>)
      : null;
  const found = registry?.found;
  if (found === false) return null;
  return (
    positiveInt(o.domain_id) ??
    positiveInt(o.domainId) ??
    positiveInt(registry?.domain_id) ??
    positiveInt(registry?.domainId) ??
    positiveInt(registry?.DomainId) ??
    null
  );
}

const VNOC_TRUTH_TIMEOUT_MS = 8_000;

/**
 * GET {VNOC_API_URL}/api/v1/mcp/domains/truth?domain= with x-api-key.
 * Returns null when the domain is not in VNOC or the API cannot be reached.
 */
export async function lookupVnocDomainIdFromApi(
  domain: string,
  fetchImpl: typeof fetch = fetch,
): Promise<number | null> {
  const base = (process.env.VNOC_API_URL || "").replace(/\/$/, "");
  const key = (
    process.env.VNOC_EXTERNAL_API_KEY ||
    process.env.VNOC_API_KEY ||
    ""
  ).trim();
  if (!base || !key) return null;

  try {
    const res = await fetchImpl(
      `${base}/api/v1/mcp/domains/truth?domain=${encodeURIComponent(domain)}`,
      {
        headers: { "x-api-key": key },
        signal: AbortSignal.timeout(VNOC_TRUTH_TIMEOUT_MS),
      },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as unknown;
    return vnocDomainIdFromTruth(body);
  } catch {
    return null;
  }
}

export type CreateNetworkCampaignDeps = {
  vnocTruthLookup?: (domain: string) => Promise<number | null>;
};

/**
 * Idempotent: create one primary public campaign for a VNOC brand, or return
 * the existing primary. Concurrent callers collapse to a single campaign via
 * conditional update on referral_campaign_id IS NULL.
 */
export async function createNetworkCampaign(
  input: CreateNetworkCampaignInput,
  deps?: CreateNetworkCampaignDeps,
): Promise<CreateNetworkCampaignResult> {
  const domain = normalizeDomain(input.domain || "");
  const brandName = String(input.brand || "").trim().slice(0, 120);
  const offer = String(input.offer || "").trim().slice(0, 2000);

  if (!domain) {
    return { ok: false, reason: "validation", error: "domain is required" };
  }
  if (!brandName) {
    return { ok: false, reason: "validation", error: "brand is required" };
  }
  if (!offer) {
    return { ok: false, reason: "validation", error: "offer is required" };
  }

  let brand = await findVnocBrand(prisma as unknown as BrandDb, domain);
  let remoteVnocId: number | null = brand?.vnoc_id ?? null;

  if (!brand || brand.vnoc_id == null) {
    const lookup = deps?.vnocTruthLookup ?? lookupVnocDomainIdFromApi;
    remoteVnocId = await lookup(domain);
    if (remoteVnocId == null) {
      return { ok: false, found: false, reason: "no VNOC brand", domain };
    }
  }

  if (brand?.referral_campaign_id) {
    return {
      ok: true,
      created: false,
      domain,
      brand: brandName,
      campaign_id: brand.referral_campaign_id,
      referral_link_format: networkReferralLinkFormat(domain),
      brand_id: brand.id,
    };
  }

  const tokenAmount = parseRewardAmount(input.reward);
  const campaignName = `${brandName} referrals`.slice(0, 200);

  const result = await prisma.$transaction(async (tx) => {
    const db = tx as unknown as BrandDb;
    // Re-check inside the transaction so a concurrent POST does not insert twice.
    let fresh = await findVnocBrand(db, domain);

    if (!fresh || fresh.vnoc_id == null) {
      const ownerId = await findVnocOwnerMemberId(db);
      if (ownerId == null || remoteVnocId == null) {
        return { kind: "missing" as const };
      }
      fresh = await findVnocBrand(db, domain);
      if (!fresh || fresh.vnoc_id == null) {
        const created = await db.member_urls.create({
          data: {
            url: `https://${domain}`,
            domain,
            member_id: ownerId,
            vnoc_id: remoteVnocId,
            in_vnoc: true,
            description: brandName,
            date_added: new Date(),
            ...newBrandVerifyFields(true),
          },
        });
        fresh = {
          id: created.id,
          domain: created.domain,
          member_id: created.member_id,
          vnoc_id: created.vnoc_id,
          referral_campaign_id: created.referral_campaign_id,
        };
      }
    }

    if (fresh.referral_campaign_id) {
      return {
        kind: "existing" as const,
        campaignId: fresh.referral_campaign_id,
        brandId: fresh.id,
      };
    }

    const campaign = await tx.member_campaigns.create({
      data: {
        name: campaignName,
        type_id: NETWORK_DEFAULT_TYPE_ID,
        url_id: fresh.id,
        member_id: fresh.member_id,
        reward_type: NETWORK_DEFAULT_REWARD_TYPE,
        goal_type: "signup",
        num_signups: 1,
        publish: NETWORK_DEFAULT_PUBLISH,
        campaign_entry_message: offer,
        reward_notify_message: `You earned ${tokenAmount} ${NETWORK_DEFAULT_TOKEN_SYMBOL} for a network referral.`,
        date_added: new Date(),
      },
    });

    await tx.campaign_reward.create({
      data: {
        campaign_id: campaign.id,
        token_symbol: NETWORK_DEFAULT_TOKEN_SYMBOL,
        token_amount: tokenAmount,
        custom_message: input.reward?.trim()
          ? input.reward.trim().slice(0, 2000)
          : null,
      },
    });

    await tx.campaign_widget.create({
      data: {
        campaign_id: campaign.id,
        header_title: campaignName.slice(0, 100),
        description: offer.slice(0, 65000),
        button_text: "Join",
        color: "D63A40",
        button_color: "D63A40",
      },
    });

    const claimed = await tx.member_urls.updateMany({
      where: { id: fresh.id, referral_campaign_id: null },
      data: { referral_campaign_id: campaign.id },
    });

    if (claimed.count === 0) {
      // Lost the race — another transaction set the primary. Remove our orphan.
      await tx.campaign_widget.deleteMany({ where: { campaign_id: campaign.id } });
      await tx.campaign_reward.deleteMany({ where: { campaign_id: campaign.id } });
      await tx.member_campaigns.delete({ where: { id: campaign.id } });
      const winner = await tx.member_urls.findUnique({
        where: { id: fresh.id },
        select: { referral_campaign_id: true },
      });
      return {
        kind: "existing" as const,
        campaignId: winner?.referral_campaign_id ?? campaign.id,
        brandId: fresh.id,
      };
    }

    return { kind: "created" as const, campaignId: campaign.id, brandId: fresh.id };
  });

  if (result.kind === "missing") {
    return { ok: false, found: false, reason: "no VNOC brand", domain };
  }

  return {
    ok: true,
    created: result.kind === "created",
    domain,
    brand: brandName,
    campaign_id: result.campaignId,
    referral_link_format: networkReferralLinkFormat(domain),
    brand_id: result.brandId,
  };
}
