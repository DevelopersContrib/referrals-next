import { prisma } from "@/lib/prisma";
import { slugifyDomain } from "@/lib/brand-slug";
import { normalizeDomain } from "@/lib/domain-brand";
import {
  lookupVnocExternalApi,
  type VnocExternalLookup,
} from "@/lib/vnoc-external-api";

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

const VNOC_BRAND_SELECT = {
  id: true,
  domain: true,
  member_id: true,
  vnoc_id: true,
  referral_campaign_id: true,
} as const;

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

async function findVnocBrand(domain: string): Promise<VnocBrandRow | null> {
  return prisma.member_urls.findFirst({
    where: {
      NOT: { vnoc_id: null },
      OR: [{ domain }, { domain: `www.${domain}` }],
    },
    orderBy: { id: "asc" },
    select: VNOC_BRAND_SELECT,
  });
}

/** Existing brand row for this domain that is not linked to VNOC yet. */
async function findUnlinkedBrand(domain: string): Promise<VnocBrandRow | null> {
  return prisma.member_urls.findFirst({
    where: {
      vnoc_id: null,
      OR: [{ domain }, { domain: `www.${domain}` }],
    },
    orderBy: { id: "asc" },
    select: VNOC_BRAND_SELECT,
  });
}

function asVnocBrand(row: {
  id: number;
  domain: string;
  member_id: number;
  vnoc_id: number | null;
  referral_campaign_id: number | null;
}): VnocBrandRow {
  return {
    id: row.id,
    domain: row.domain,
    member_id: row.member_id,
    vnoc_id: row.vnoc_id,
    referral_campaign_id: row.referral_campaign_id,
  };
}

/** Stamp the VNOC id onto the existing unlinked row. Does not insert a second row. */
async function claimUnlinkedBrand(
  domain: string,
  vnocDomainId: number,
): Promise<VnocBrandRow | null> {
  const unlinked = await findUnlinkedBrand(domain);
  if (!unlinked) return null;
  try {
    const claimed = await prisma.member_urls.updateMany({
      where: { id: unlinked.id, vnoc_id: null },
      data: { vnoc_id: vnocDomainId, in_vnoc: true },
    });
    if (claimed.count === 0) return findVnocBrand(domain);
    const updated = await prisma.member_urls.findFirst({
      where: { id: unlinked.id },
      select: VNOC_BRAND_SELECT,
    });
    return updated ? asVnocBrand(updated) : findVnocBrand(domain);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return findVnocBrand(domain);
    }
    throw err;
  }
}

/**
 * Find the member_id used by existing VNOC brand rows — the platform owner
 * that owns network brands. Falls back to null if no VNOC brands exist yet.
 */
export async function findVnocOwnerMemberId(): Promise<number | null> {
  const row = await prisma.member_urls.findFirst({
    where: { NOT: { vnoc_id: null }, in_vnoc: true },
    orderBy: { date_added: "asc" },
    select: { member_id: true },
  });
  return row?.member_id ?? null;
}

/**
 * When `findVnocBrand` returns nothing, check the VNOC external API and
 * either claim an existing unlinked `member_urls` row or auto-create one
 * if the domain exists in the VNOC portfolio.
 *
 * Race-safe via unique index `uniq_member_urls_vnoc_id`: a concurrent insert
 * of the same VNOC id raises P2002 and we refetch the winning row. No rows
 * are deleted.
 */
export async function findOrCreateVnocBrand(
  domain: string,
  brandName: string,
  externalLookup: VnocExternalLookup = lookupVnocExternalApi,
): Promise<VnocBrandRow | null> {
  const existing = await findVnocBrand(domain);
  if (existing) return existing;

  const vnoc = await externalLookup(domain);
  if (!vnoc.matched || vnoc.vnocDomainId == null) return null;

  const claimed = await claimUnlinkedBrand(domain, vnoc.vnocDomainId);
  if (claimed) return claimed;

  const ownerId = await findVnocOwnerMemberId();
  if (ownerId == null) {
    console.error("[network-campaign] No VNOC owner member_id found — cannot auto-create brand row");
    return null;
  }

  const raceCheck = await findVnocBrand(domain);
  if (raceCheck) return raceCheck;

  const claimedAfterRace = await claimUnlinkedBrand(domain, vnoc.vnocDomainId);
  if (claimedAfterRace) return claimedAfterRace;

  const slug = slugifyDomain(domain);
  try {
    const created = await prisma.member_urls.create({
      data: {
        url: `https://${domain}`,
        domain,
        slug,
        member_id: ownerId,
        vnoc_id: vnoc.vnocDomainId,
        in_vnoc: true,
        description: vnoc.description ?? null,
      },
    });
    return asVnocBrand(created);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return findVnocBrand(domain);
    }
    throw err;
  }
}

/**
 * Idempotent: create one primary public campaign for a VNOC brand, or return
 * the existing primary. Concurrent callers collapse to a single campaign via
 * conditional update on referral_campaign_id IS NULL.
 *
 * When no local brand row exists, calls the VNOC external API and auto-creates
 * the row if the domain is confirmed in the VNOC portfolio.
 */
export async function createNetworkCampaign(
  input: CreateNetworkCampaignInput,
  deps?: { externalLookup?: VnocExternalLookup },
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

  const brand = await findOrCreateVnocBrand(domain, brandName, deps?.externalLookup);
  if (!brand || brand.vnoc_id == null) {
    return { ok: false, found: false, reason: "no VNOC brand", domain };
  }

  if (brand.referral_campaign_id) {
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
    // Re-read inside the transaction for races.
    const fresh = await tx.member_urls.findUnique({
      where: { id: brand.id },
      select: { id: true, member_id: true, referral_campaign_id: true },
    });
    if (!fresh) {
      return { kind: "missing" as const };
    }
    if (fresh.referral_campaign_id) {
      return {
        kind: "existing" as const,
        campaignId: fresh.referral_campaign_id,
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
      };
    }

    return { kind: "created" as const, campaignId: campaign.id };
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
    brand_id: brand.id,
  };
}
