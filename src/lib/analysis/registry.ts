/** Maps each module name to a runner that reads inputs from the DB and writes its result table. */
import type { brand_analysis } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hasOpenAI } from "@/lib/openai";
import type { DiscoveredSocial, ModuleName, ModuleRunner } from "./types";
import { lookupVnocDomain } from "./vnoc";
import { memberIdIsPlatformAdmin } from "@/lib/platform-admin";
import { crawlSite } from "./crawler";
import { discoverSocialsFromHtml, mergeSocials } from "./social";
import {
  fallbackCampaigns,
  generateBrandProfile,
  generateCampaigns,
  profileFromContext,
  type BrandContext,
  type BrandProfile,
  type CampaignBrief,
  type CampaignSuggestion,
} from "./intelligence";
import { JOB_TIMEOUT_MS } from "./types";
import { generateCampaignHeroImage } from "./campaign-hero-image";

// ── vnoc ──────────────────────────────────────────────────────────────────
const vnocRunner: ModuleRunner = async (analysis) => {
  const match = await lookupVnocDomain(analysis.domain);

  await prisma.brand_vnoc.deleteMany({ where: { analysis_id: analysis.id } });
  await prisma.brand_vnoc.create({
    data: {
      analysis_id: analysis.id,
      matched: match.matched,
      vnoc_domain_id: match.vnocDomainId ?? undefined,
      name: match.name ?? undefined,
      logo_url: match.logoUrl ?? undefined,
      description: match.description ?? undefined,
      tagline: match.tagline ?? undefined,
      socials: match.socials as unknown as object,
      raw: (match.raw ?? undefined) as object | undefined,
    },
  });

  if (match.matched && analysis.url_id) {
    const owner = await prisma.member_urls.findUnique({
      where: { id: analysis.url_id },
      select: { member_id: true },
    });
    const ownerIsAdmin = owner
      ? await memberIdIsPlatformAdmin(owner.member_id)
      : false;
    // Never grant a free network brand to a regular member, even if analysis
    // matched the VNOC registry (e.g. they slipped in while lookup was down).
    if (!ownerIsAdmin) return;

    await prisma.brand_analysis.update({
      where: { id: analysis.id },
      data: { in_vnoc: true, vnoc_id: match.vnocDomainId ?? undefined },
    });
    await prisma.member_urls.update({
      where: { id: analysis.url_id },
      data: {
        in_vnoc: true,
        vnoc_id: match.vnocDomainId ?? undefined,
        domain_verified_at: new Date(),
        ...(match.logoUrl ? { logo_url: match.logoUrl.slice(0, 200) } : {}),
      },
    });
  }
};

// ── crawl ─────────────────────────────────────────────────────────────────
const crawlRunner: ModuleRunner = async (analysis) => {
  const c = await crawlSite(analysis.input_url);

  // Give the brand the logo we found on its site, unless the owner (or the
  // VNOC match) already set one. Settings, the widget and public pages read it.
  if (analysis.url_id && c.logoUrl && c.logoUrl.length <= 200) {
    await prisma.member_urls.updateMany({
      where: {
        id: analysis.url_id,
        OR: [{ logo_url: null }, { logo_url: "" }, { logo_url: "0" }],
      },
      data: { logo_url: c.logoUrl },
    });
  }

  await prisma.brand_crawl.deleteMany({ where: { analysis_id: analysis.id } });
  await prisma.brand_crawl.create({
    data: {
      analysis_id: analysis.id,
      name: c.name ?? undefined,
      logo_url: c.logoUrl?.slice(0, 500) ?? undefined,
      favicon_url: c.faviconUrl?.slice(0, 500) ?? undefined,
      title: c.title?.slice(0, 250) ?? undefined,
      meta_description: c.metaDescription ?? undefined,
      primary_cta: c.primaryCta?.slice(0, 250) ?? undefined,
      colors: c.colors as unknown as object,
      fonts: c.fonts as unknown as object,
      products: c.products as unknown as object,
      services: c.services as unknown as object,
      pricing: c.pricing as unknown as object,
      emails: c.emails as unknown as object,
      phones: c.phones as unknown as object,
      addresses: c.addresses as unknown as object,
      languages: c.languages as unknown as object,
      currencies: c.currencies as unknown as object,
      pages_crawled: c.pagesCrawled,
      // Keep homepage/contact HTML so the social module doesn't re-fetch.
      raw: { homepageHtml: c.homepageHtml, contactHtml: c.contactHtml } as object,
    },
  });
};

// ── social ──────────────────────────────────────────────────────────────────
const socialRunner: ModuleRunner = async (analysis) => {
  const crawl = await prisma.brand_crawl.findFirst({
    where: { analysis_id: analysis.id },
    orderBy: { id: "desc" },
  });
  const vnoc = await prisma.brand_vnoc.findFirst({
    where: { analysis_id: analysis.id },
    orderBy: { id: "desc" },
  });

  const raw = (crawl?.raw ?? {}) as { homepageHtml?: string; contactHtml?: string };
  const html = `${raw.homepageHtml || ""}\n${raw.contactHtml || ""}`;
  const crawled = html.trim() ? discoverSocialsFromHtml(html) : [];
  const vnocSocials = ((vnoc?.socials as unknown as DiscoveredSocial[]) || []).map((s) => ({
    ...s,
    source: "vnoc" as const,
  }));

  const merged = mergeSocials(vnocSocials, crawled);

  await prisma.brand_social.deleteMany({ where: { analysis_id: analysis.id } });
  if (merged.length) {
    await prisma.brand_social.createMany({
      data: merged.map((s) => ({
        analysis_id: analysis.id,
        platform: s.platform.slice(0, 40),
        url: s.url.slice(0, 500),
        source: s.source,
        verified: false,
      })),
    });
  }
};

// ── shared context builder for the AI modules ──────────────────────────────
export async function buildContext(analysis: brand_analysis): Promise<BrandContext> {
  const crawl = await prisma.brand_crawl.findFirst({
    where: { analysis_id: analysis.id },
    orderBy: { id: "desc" },
  });
  const vnoc = await prisma.brand_vnoc.findFirst({
    where: { analysis_id: analysis.id },
    orderBy: { id: "desc" },
  });
  const socials = await prisma.brand_social.findMany({
    where: { analysis_id: analysis.id },
  });

  const asArr = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);

  return {
    domain: analysis.domain,
    url: analysis.input_url,
    // VNOC name/description are authoritative; fall back to crawl.
    name: vnoc?.name || crawl?.name || null,
    description: vnoc?.description || crawl?.meta_description || null,
    tagline: vnoc?.tagline || null,
    title: crawl?.title || null,
    metaDescription: crawl?.meta_description || null,
    products: asArr(crawl?.products),
    services: asArr(crawl?.services),
    pricing: asArr(crawl?.pricing),
    primaryCta: crawl?.primary_cta || null,
    languages: asArr(crawl?.languages),
    currencies: asArr(crawl?.currencies),
    socials: socials.map((s) => ({ platform: s.platform, url: s.url })),
    inVnoc: analysis.in_vnoc,
  };
}

// ── intelligence ────────────────────────────────────────────────────────────
const intelligenceRunner: ModuleRunner = async (analysis) => {
  const ctx = await buildContext(analysis);
  const profile = hasOpenAI()
    ? await generateBrandProfile(ctx)
    : profileFromContext(ctx);

  await prisma.brand_intelligence.deleteMany({ where: { analysis_id: analysis.id } });
  await prisma.brand_intelligence.create({
    data: {
      analysis_id: analysis.id,
      summary: profile.summary,
      industry: profile.industry,
      icp: profile.icp,
      target_audience: profile.targetAudience,
      products: profile.products,
      usp: profile.usp,
      brand_voice: profile.brandVoice,
      advantages: profile.advantages as unknown as object,
      weaknesses: profile.weaknesses as unknown as object,
      opportunities: profile.opportunities as unknown as object,
      readiness_score: profile.readinessScore,
    },
  });
};

// ── campaigns ────────────────────────────────────────────────────────────────
const campaignsRunner: ModuleRunner = async (analysis) => {
  if (!hasOpenAI()) throw new Error("OPENAI_API_KEY not configured");
  const ctx = await buildContext(analysis);
  const intel = await prisma.brand_intelligence.findFirst({
    where: { analysis_id: analysis.id },
    orderBy: { id: "desc" },
  });
  if (!intel) throw new Error("intelligence result missing");

  const profile = {
    summary: intel.summary || "",
    industry: intel.industry || "",
    icp: intel.icp || "",
    targetAudience: intel.target_audience || "",
    products: intel.products || "",
    usp: intel.usp || "",
    brandVoice: intel.brand_voice || "",
    advantages: (intel.advantages as unknown as string[]) || [],
    weaknesses: (intel.weaknesses as unknown as string[]) || [],
    opportunities: (intel.opportunities as unknown as string[]) || [],
    readinessScore: intel.readiness_score || 60,
  };

  const campaigns = await generateCampaigns(ctx, profile);
  await replaceCampaignSuggestions(analysis.id, campaigns);
};

export class AnalysisNotReadyError extends Error {
  code = "STILL_RUNNING" as const;
}

function profileFromIntel(intel: {
  summary: string | null;
  industry: string | null;
  icp: string | null;
  target_audience: string | null;
  products: string | null;
  usp: string | null;
  brand_voice: string | null;
  advantages: unknown;
  weaknesses: unknown;
  opportunities: unknown;
  readiness_score: number | null;
}): BrandProfile {
  const asArr = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);
  return {
    summary: intel.summary || "",
    industry: intel.industry || "",
    icp: intel.icp || "",
    targetAudience: intel.target_audience || "",
    products: intel.products || "",
    usp: intel.usp || "",
    brandVoice: intel.brand_voice || "",
    advantages: asArr(intel.advantages),
    weaknesses: asArr(intel.weaknesses),
    opportunities: asArr(intel.opportunities),
    readinessScore: intel.readiness_score || 60,
  };
}

function contextHasSignals(ctx: BrandContext): boolean {
  return Boolean(
    ctx.name ||
      ctx.description ||
      ctx.metaDescription ||
      ctx.services.length ||
      ctx.products.length ||
      ctx.socials.length,
  );
}

export async function regenerateCampaignsForJob(
  analysisId: number,
  brief: CampaignBrief
) {
  const analysis = await prisma.brand_analysis.findUnique({ where: { id: analysisId } });
  if (!analysis) throw new Error("Analysis not found");

  const ctx = await buildContext(analysis);
  const running =
    analysis.status === "pending" || analysis.status === "running";
  const started = analysis.started_at?.getTime() ?? 0;
  const expired = Boolean(started) && Date.now() - started >= JOB_TIMEOUT_MS;
  if (running && !expired && !contextHasSignals(ctx)) {
    throw new AnalysisNotReadyError(
      "Brand analysis is still running. Try again in a moment.",
    );
  }

  const intel = await prisma.brand_intelligence.findFirst({
    where: { analysis_id: analysis.id },
    orderBy: { id: "desc" },
  });

  let profile: BrandProfile | null = intel ? profileFromIntel(intel) : null;
  if (!profile && hasOpenAI()) {
    try {
      profile = await Promise.race([
        generateBrandProfile(ctx),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("intelligence timeout")), 15_000),
        ),
      ]);
      await prisma.brand_intelligence.deleteMany({ where: { analysis_id: analysis.id } });
      await prisma.brand_intelligence.create({
        data: {
          analysis_id: analysis.id,
          summary: profile.summary,
          industry: profile.industry,
          icp: profile.icp,
          target_audience: profile.targetAudience,
          products: profile.products,
          usp: profile.usp,
          brand_voice: profile.brandVoice,
          advantages: profile.advantages as unknown as object,
          weaknesses: profile.weaknesses as unknown as object,
          opportunities: profile.opportunities as unknown as object,
          readiness_score: profile.readinessScore,
        },
      });
    } catch (err) {
      console.error("[analysis] intelligence fallback", err instanceof Error ? err.message : err);
      profile = null;
    }
  }
  if (!profile) profile = profileFromContext(ctx);

  let campaigns: CampaignSuggestion[];
  let bannerImageUrl: string | null = null;
  try {
    if (!hasOpenAI()) throw new Error("OPENAI_API_KEY not configured");
    const imagePromise =
      brief.wantImage === false
        ? Promise.resolve(null)
        : generateCampaignHeroImage({
            memberId: analysis.member_id,
            domain: analysis.domain,
            industry: profile.industry,
            brandVoice: profile.brandVoice,
            summary: profile.summary,
            color: brief.color,
            copyTone: brief.copyTone,
            goalKind: brief.goalKind,
            designStyle: brief.designStyle,
          });
    const generated = await Promise.all([
      generateCampaigns(ctx, profile, brief),
      imagePromise,
    ]);
    campaigns = generated[0];
    bannerImageUrl = generated[1];
  } catch (err) {
    console.error("[analysis] campaign fallback", err instanceof Error ? err.message : err);
    campaigns = fallbackCampaigns(ctx, brief);
    bannerImageUrl = null;
  }
  await replaceCampaignSuggestions(analysis.id, campaigns, brief, bannerImageUrl);
}

async function replaceCampaignSuggestions(
  analysisId: number,
  campaigns: CampaignSuggestion[],
  brief?: CampaignBrief,
  bannerImageUrl?: string | null
) {
  await prisma.brand_campaign_suggestion.deleteMany({ where: { analysis_id: analysisId } });
  await prisma.brand_campaign_suggestion.createMany({
    data: campaigns.map((c: CampaignSuggestion, i) => ({
      analysis_id: analysisId,
      kind: c.kind,
      name: c.name,
      reward_type: c.rewardType,
      headline: c.headline,
      description: c.description,
      payload: {
        landingCopy: c.landingCopy,
        emailSequence: c.emailSequence,
        socialPosts: c.socialPosts,
        sms: c.sms,
        widgetCopy: c.widgetCopy,
        successPage: c.successPage,
        fraudTips: c.fraudTips,
        launchChannels: c.launchChannels,
        ...(brief
          ? {
              accentColor: brief.color,
              goalType: brief.goalType,
              copyTone: brief.copyTone,
              designStyle: brief.designStyle,
            }
          : {}),
        ...(bannerImageUrl ? { bannerImageUrl } : {}),
      } as object,
      predicted_conversion: c.predictedConversion,
      predicted_referrals: c.predictedReferrals,
      estimated_roi: c.estimatedRoi,
      sort_order: i,
    })),
  });
}

export const RUNNERS: Record<ModuleName, ModuleRunner> = {
  vnoc: vnocRunner,
  crawl: crawlRunner,
  social: socialRunner,
  intelligence: intelligenceRunner,
  campaigns: campaignsRunner,
};
