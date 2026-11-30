import { unstable_cache } from "next/cache";
import { NETWORK_SITES, networkSiteUrl } from "@/lib/network-sites";
import { prisma } from "@/lib/prisma";
import { getSocialProofStats } from "@/lib/social-proof";

/** Bust homepage / public pulse when brands, campaigns, or billing change. */
export const HOMEPAGE_PULSE_TAG = "homepage-network-pulse";

export type FooterCampaignCard = {
  id: number;
  name: string;
  domain: string;
  /** Live brand site (https://domain) — not the referrals.com campaign page. */
  href: string;
  logoUrl: string | null;
  clicks: number;
  sharers: number;
  participants: number;
  impressions: number;
  rank: number;
};

/** Plain domain link — no logo. */
export type FooterDomainCard = {
  id: number | string;
  domain: string;
  href: string;
};

/** Platform-wide totals worth showing publicly (same ledgers as admin). */
export type NetworkPulseStats = {
  brands: number;
  campaigns: number;
  participants: number;
  shares: number;
  clicks: number;
  impressions: number;
  weeklyCampaigns: number;
  recentSignups: number;
  newDomainsWeek: number;
};

export type FooterActivity = {
  stats: NetworkPulseStats;
  campaigns: FooterCampaignCard[];
  newDomains: FooterDomainCard[];
};

function brandSiteHref(domain: string): string {
  const host = domain.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  return `https://${host}`;
}

/** Capitalize each dotted / hyphenated segment: referrals.net → Referrals.Net */
export function capitalizeDomain(domain: string): string {
  return domain
    .replace(/^www\./i, "")
    .split(".")
    .map((part) =>
      part
        .split("-")
        .map((seg) =>
          seg ? seg.charAt(0).toUpperCase() + seg.slice(1).toLowerCase() : seg,
        )
        .join("-"),
    )
    .join(".");
}

async function loadPulseStats(): Promise<NetworkPulseStats> {
  const proof = await getSocialProofStats();
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  try {
    const [campaigns, participants, clicksAgg, impressionsAgg, newDomainsWeek] =
      await Promise.all([
        prisma.member_campaigns.count(),
        prisma.campaign_participants.count(),
        prisma.participants_share.aggregate({ _sum: { clicks: true } }),
        prisma.campaign_widget_impressions_count.aggregate({
          _sum: { views: true },
        }),
        prisma.member_urls.count({ where: { date_added: { gte: weekAgo } } }),
      ]);

    return {
      brands: proof.brands,
      campaigns,
      participants,
      // Raw ledger — scale with forPublicShareClickDisplay() in public UI only.
      shares: Number(proof.totalShares ?? 0),
      clicks: Number(clicksAgg._sum.clicks ?? 0),
      impressions: Number(impressionsAgg._sum.views ?? 0),
      weeklyCampaigns: proof.weeklyCampaigns,
      recentSignups: proof.recentSignups,
      newDomainsWeek,
    };
  } catch {
    return {
      brands: proof.brands,
      campaigns: 0,
      participants: 0,
      shares: Number(proof.totalShares ?? 0),
      clicks: 0,
      impressions: 0,
      weeklyCampaigns: proof.weeklyCampaigns,
      recentSignups: proof.recentSignups,
      newDomainsWeek: 0,
    };
  }
}

async function loadTopCampaigns(): Promise<FooterCampaignCard[]> {
  const ranked = await prisma.participants_share.groupBy({
    by: ["campaign_id"],
    _sum: { clicks: true },
    _count: { id: true },
    orderBy: { _sum: { clicks: "desc" } },
    take: 40,
  });
  if (!ranked.length) return [];

  const campaignIds = ranked.map((r) => r.campaign_id);
  const campaigns = await prisma.member_campaigns.findMany({
    where: {
      id: { in: campaignIds },
      publish: "public",
      OR: [{ is_sample: false }, { is_sample: null }],
    },
    select: { id: true, name: true, url_id: true },
  });
  const campaignById = new Map(campaigns.map((c) => [c.id, c]));

  const urlIds = [...new Set(campaigns.map((c) => c.url_id))];
  const brands = urlIds.length
    ? await prisma.member_urls.findMany({
        where: { id: { in: urlIds } },
        select: { id: true, domain: true, slug: true, logo_url: true },
      })
    : [];
  const brandById = new Map(brands.map((b) => [b.id, b]));

  // First pass: pick top 4 public campaigns with clicks
  const shortlist: {
    campaignId: number;
    name: string;
    domain: string;
    href: string;
    logoUrl: string | null;
    clicks: number;
    sharers: number;
  }[] = [];

  for (const row of ranked) {
    const campaign = campaignById.get(row.campaign_id);
    if (!campaign) continue;
    const brand = brandById.get(campaign.url_id);
    if (!brand?.domain) continue;
    const clicks = Number(row._sum.clicks ?? 0);
    if (clicks <= 0) continue;
    const domain = brand.domain.replace(/^www\./, "");
    shortlist.push({
      campaignId: campaign.id,
      name: campaign.name,
      domain,
      href: brandSiteHref(domain),
      logoUrl: brand.logo_url,
      clicks,
      sharers: Number(row._count.id ?? 0),
    });
    if (shortlist.length >= 4) break;
  }

  if (!shortlist.length) return [];

  const ids = shortlist.map((s) => s.campaignId);
  const [participantCounts, impressionRows] = await Promise.all([
    prisma.campaign_participants.groupBy({
      by: ["campaign_id"],
      where: { campaign_id: { in: ids } },
      _count: { id: true },
    }),
    prisma.campaign_widget_impressions_count.findMany({
      where: { campaign_id: { in: ids } },
      select: { campaign_id: true, views: true },
    }),
  ]);

  const participantsById = new Map(
    participantCounts.map((r) => [r.campaign_id, Number(r._count.id ?? 0)]),
  );
  const impressionsById = new Map(
    impressionRows.map((r) => [r.campaign_id, Number(r.views ?? 0)]),
  );

  return shortlist.map((s, i) => ({
    id: s.campaignId,
    name: s.name,
    domain: s.domain,
    href: s.href,
    logoUrl: s.logoUrl,
    // Raw ledger — public UI scales clicks/sharers for display.
    clicks: s.clicks,
    sharers: s.sharers,
    participants: participantsById.get(s.campaignId) ?? 0,
    impressions: impressionsById.get(s.campaignId) ?? 0,
    rank: i + 1,
  }));
}

const SHOWCASE_LIMIT = 12;

/**
 * Mix of our network sites, paid/premium brands, and recently added domains.
 * Deduped by domain — plain links, no logos.
 */
async function loadShowcaseDomains(): Promise<FooterDomainCard[]> {
  const cards: FooterDomainCard[] = [];
  const seen = new Set<string>();

  const push = (card: FooterDomainCard) => {
    const key = card.domain.replace(/^www\./, "").toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    cards.push({ ...card, domain: key });
  };

  for (const site of NETWORK_SITES.filter((s) => s.enabled)) {
    push({
      id: `network-${site.key}`,
      domain: site.domain,
      href: networkSiteUrl(site),
    });
  }

  const now = new Date();
  try {
    const [paid, recent] = await Promise.all([
      prisma.member_urls.findMany({
        where: {
          plan_expiry: { gt: now },
          domain: { not: "" },
        },
        orderBy: { plan_expiry: "desc" },
        take: 24,
        select: { id: true, domain: true },
      }),
      prisma.member_urls.findMany({
        orderBy: { date_added: "desc" },
        take: 24,
        select: { id: true, domain: true },
      }),
    ]);

    for (const row of [...paid, ...recent]) {
      if (cards.length >= SHOWCASE_LIMIT) break;
      const domain = row.domain.replace(/^www\./, "").toLowerCase();
      if (!domain) continue;
      push({
        id: row.id,
        domain,
        href: brandSiteHref(domain),
      });
    }
  } catch {
    /* network sites alone are still useful */
  }

  return cards.slice(0, SHOWCASE_LIMIT);
}

async function loadFooterActivity(): Promise<FooterActivity> {
  const stats = await loadPulseStats();
  try {
    const [campaigns, newDomains] = await Promise.all([
      loadTopCampaigns(),
      loadShowcaseDomains(),
    ]);
    return { stats, campaigns, newDomains };
  } catch {
    return { stats, campaigns: [], newDomains: [] };
  }
}

/**
 * Cached network pulse for homepage + public API.
 * Revalidates every 5 minutes, or sooner via {@link revalidateHomepagePulse}.
 */
export const getFooterActivity = unstable_cache(
  loadFooterActivity,
  ["homepage-network-pulse", "v2-raw-shares-clicks"],
  { revalidate: 300, tags: [HOMEPAGE_PULSE_TAG] },
);

/** Call after brand / campaign / billing writes that change public totals. */
export async function revalidateHomepagePulse() {
  const { revalidateTag } = await import("next/cache");
  // Next 16 requires a cache profile; "max" expires the tag immediately.
  revalidateTag(HOMEPAGE_PULSE_TAG, "max");
}
