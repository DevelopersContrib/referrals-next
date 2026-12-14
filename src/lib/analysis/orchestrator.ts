/**
 * Job lifecycle + serverless fan-out for the brand-analysis pipeline.
 *
 * MySQL is the queue. Each module is its own HTTP invocation (/run/[module]) so
 * modules run in parallel with independent timeout budgets. When a module
 * finishes it schedules any dependents whose deps are all terminal. A Vercel
 * cron sweeper retries anything stuck/failed.
 */
import type { brand_analysis } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { after } from "next/server";
import { claimBrandSlug, extractDomainFromUrl } from "@/lib/brand-access";
import { cleanupOrphanDraftFromFailedJob } from "./cleanup";
import {
  fanOutAnalysisModule,
  shouldFanOutAnalysisModules,
} from "./fanout";
import { RUNNERS } from "./registry";
import { clientSafeMessage } from "@/lib/api/public-error";
import {
  JOB_TIMEOUT_MS,
  MODULE_DEPS,
  MODULE_TIMEOUT_MS,
  ONBOARDING_MODULES,
  isModuleName,
  type ModuleName,
} from "./types";
import { assertMemberMayClaimBrandDomain } from "@/lib/vnoc-brand-claim";
import { newBrandVerifyFields } from "@/lib/domain-verify";
import { memberIdIsPlatformAdmin } from "@/lib/platform-admin";

const MAX_ATTEMPTS = 3;
const TERMINAL = ["done", "failed"];

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("This step couldn't finish")), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function normalizeInputUrl(raw: string): string {
  const t = raw.trim();
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

/** Create the draft brand + analysis job + one module row per analyzer. */
export async function createAnalysisJob(
  memberId: number,
  rawUrl: string,
  requestedSlug?: string,
) {
  const input_url = normalizeInputUrl(rawUrl);
  const domain = extractDomainFromUrl(input_url);
  await assertMemberMayClaimBrandDomain({ domain, memberId });
  const admin = await memberIdIsPlatformAdmin(memberId);

  // Draft brand so the analysis can seed logo/vnoc onto it immediately.
  const brand = await prisma.member_urls.create({
    data: {
      url: input_url,
      member_id: memberId,
      domain,
      ...newBrandVerifyFields(admin),
    },
  });

  // Reserve the public address up front — the member was shown it before they
  // hit Analyze, and launch must not silently hand them a different one.
  const slug = await claimBrandSlug(brand.id, requestedSlug, domain);

  const analysis = await prisma.brand_analysis.create({
    data: {
      member_id: memberId,
      url_id: brand.id,
      input_url,
      domain,
      status: "pending",
    },
  });

  await createModuleRows(analysis.id, [...ONBOARDING_MODULES]);

  return { analysis, brandId: brand.id, slug };
}

async function createModuleRows(
  analysisId: number,
  modules: readonly ModuleName[],
) {
  await prisma.brand_analysis_module.createMany({
    data: modules.map((m) => ({
      analysis_id: analysisId,
      module: m,
      status: "pending",
      depends_on: MODULE_DEPS[m].join(",") || null,
    })),
  });
}

/** Prior analysis with crawl + intelligence already complete — reuse for Design with AI. */
async function findReusableAnalysis(urlId: number) {
  const priorJobs = await prisma.brand_analysis.findMany({
    where: { url_id: urlId, status: "done" },
    orderBy: { completed_at: "desc" },
    take: 5,
  });

  for (const job of priorJobs) {
    const modules = await prisma.brand_analysis_module.findMany({
      where: { analysis_id: job.id },
    });
    const crawlDone = modules.some(
      (m) => m.module === "crawl" && m.status === "done",
    );
    const intelDone = modules.some(
      (m) => m.module === "intelligence" && m.status === "done",
    );
    if (crawlDone && intelDone) return job;
  }
  return null;
}

async function copyAnalysisArtifacts(
  fromAnalysisId: number,
  toAnalysisId: number,
) {
  const [vnoc, crawl, socials, intel] = await Promise.all([
    prisma.brand_vnoc.findFirst({
      where: { analysis_id: fromAnalysisId },
      orderBy: { id: "desc" },
    }),
    prisma.brand_crawl.findFirst({
      where: { analysis_id: fromAnalysisId },
      orderBy: { id: "desc" },
    }),
    prisma.brand_social.findMany({ where: { analysis_id: fromAnalysisId } }),
    prisma.brand_intelligence.findFirst({
      where: { analysis_id: fromAnalysisId },
      orderBy: { id: "desc" },
    }),
  ]);

  if (vnoc) {
    await prisma.brand_vnoc.create({
      data: {
        analysis_id: toAnalysisId,
        matched: vnoc.matched,
        vnoc_domain_id: vnoc.vnoc_domain_id ?? undefined,
        name: vnoc.name ?? undefined,
        logo_url: vnoc.logo_url ?? undefined,
        description: vnoc.description ?? undefined,
        tagline: vnoc.tagline ?? undefined,
        socials: vnoc.socials as object,
        raw: vnoc.raw as object | undefined,
      },
    });
  }

  if (crawl) {
    await prisma.brand_crawl.create({
      data: {
        analysis_id: toAnalysisId,
        name: crawl.name ?? undefined,
        logo_url: crawl.logo_url ?? undefined,
        favicon_url: crawl.favicon_url ?? undefined,
        title: crawl.title ?? undefined,
        meta_description: crawl.meta_description ?? undefined,
        primary_cta: crawl.primary_cta ?? undefined,
        colors: crawl.colors as object,
        fonts: crawl.fonts as object,
        products: crawl.products as object,
        services: crawl.services as object,
        pricing: crawl.pricing as object,
        emails: crawl.emails as object,
        phones: crawl.phones as object,
        addresses: crawl.addresses as object,
        languages: crawl.languages as object,
        currencies: crawl.currencies as object,
        pages_crawled: crawl.pages_crawled,
        raw: crawl.raw as object,
      },
    });
  }

  if (socials.length) {
    await prisma.brand_social.createMany({
      data: socials.map((s) => ({
        analysis_id: toAnalysisId,
        platform: s.platform,
        url: s.url,
        source: s.source,
        verified: s.verified,
      })),
    });
  }

  if (intel) {
    await prisma.brand_intelligence.create({
      data: {
        analysis_id: toAnalysisId,
        summary: intel.summary,
        industry: intel.industry,
        icp: intel.icp,
        target_audience: intel.target_audience,
        products: intel.products,
        usp: intel.usp,
        brand_voice: intel.brand_voice,
        advantages: intel.advantages as object,
        weaknesses: intel.weaknesses as object,
        opportunities: intel.opportunities as object,
        readiness_score: intel.readiness_score,
      },
    });
  }
}

/** Analyze an existing brand — does not create another member_urls row. */
export async function createAnalysisJobForBrand(
  memberId: number,
  brand: { id: number; url: string; domain: string },
) {
  const input_url = normalizeInputUrl(brand.url || brand.domain);
  const domain = extractDomainFromUrl(input_url) || brand.domain;
  const prior = await findReusableAnalysis(brand.id);

  const analysis = await prisma.brand_analysis.create({
    data: {
      member_id: memberId,
      url_id: brand.id,
      input_url,
      domain,
      status: prior ? "running" : "pending",
      ...(prior
        ? {
            in_vnoc: prior.in_vnoc,
            vnoc_id: prior.vnoc_id ?? undefined,
            started_at: new Date(),
          }
        : {}),
    },
  });

  if (prior) {
    await createModuleRows(analysis.id, [...ONBOARDING_MODULES]);
    await prisma.brand_analysis_module.updateMany({
      where: { analysis_id: analysis.id },
      data: { status: "done", completed_at: new Date() },
    });
    await copyAnalysisArtifacts(prior.id, analysis.id);
    const scores = await computeScores(analysis.id);
    await prisma.brand_analysis.update({
      where: { id: analysis.id },
      data: {
        status: "done",
        completed_at: new Date(),
        website_score: scores.website,
        social_score: scores.social,
        referral_score: scores.referral,
        overall_health: scores.overall,
      },
    });
    console.info(
      `[analysis] job ${analysis.id} reused prior job ${prior.id} for brand ${brand.id}`,
    );
  } else {
    await createModuleRows(analysis.id, [...ONBOARDING_MODULES]);
  }

  return { analysis, brandId: brand.id, reused: Boolean(prior) };
}

/**
 * Trigger a module to run. Uses after() (in-process, no network roundtrip)
 * as the primary mechanism. HTTP fan-out is only used when explicitly opted
 * in via ANALYSIS_FORCE_FANOUT=true — self-referential HTTP is blocked by
 * Cloudflare (403) and Vercel Deployment Protection in production.
 */
function triggerModule(jobId: number, module: ModuleName) {
  const run = () => runModuleAndAdvance(jobId, module);
  try {
    after(run);
    return;
  } catch {
    // after() unavailable (should not happen in request/cron context)
  }
  if (shouldFanOutAnalysisModules()) {
    console.info(
      `[analysis] job ${jobId} module ${module}: after() unavailable, using fan-out`,
    );
    fanOutAnalysisModule(jobId, module);
    return;
  }
  console.warn(
    `[analysis] job ${jobId} module ${module}: after() unavailable, running inline`,
  );
  void run();
}

/** Claim a pending module (pending -> queued) atomically, then trigger it. */
export async function scheduleReady(jobId: number) {
  const modules = await prisma.brand_analysis_module.findMany({
    where: { analysis_id: jobId },
  });
  const statusByName = new Map(modules.map((m) => [m.module, m.status]));

  for (const m of modules) {
    if (m.status !== "pending") continue;
    const deps = (m.depends_on || "")
      .split(",")
      .map((d) => d.trim())
      .filter(Boolean);
    const ready = deps.every((d) =>
      TERMINAL.includes(statusByName.get(d) || ""),
    );
    if (!ready) continue;
    if (!isModuleName(m.module)) continue;

    const claimed = await prisma.brand_analysis_module.updateMany({
      where: { id: m.id, status: "pending" },
      data: { status: "queued", started_at: new Date() },
    });
    if (claimed.count === 1) {
      void triggerModule(jobId, m.module);
    }
  }
}

/** Kick off a freshly-created job (triggers modules with no deps). */
export async function kickoffJob(jobId: number) {
  console.info(`[analysis] job ${jobId} kickoff`);
  await prisma.brand_analysis.update({
    where: { id: jobId },
    data: { status: "running", started_at: new Date() },
  });
  await scheduleReady(jobId);
}

/**
 * Execute one module and advance the graph. Safe to call from after() or the
 * cron sweeper. Idempotent-ish via the queued->running claim.
 */
/** Fail anything still open once the job is older than JOB_TIMEOUT_MS. */
export async function expireJobIfNeeded(jobId: number): Promise<boolean> {
  const job = await prisma.brand_analysis.findUnique({
    where: { id: jobId },
    select: { status: true, started_at: true, date_added: true },
  });
  if (!job || (job.status !== "pending" && job.status !== "running")) return false;

  const moduleStaleCutoff = new Date(
    Date.now() - MODULE_TIMEOUT_MS - 5_000,
  );
  const queuedStaleCutoff = new Date(Date.now() - 45_000);
  const expiredRunning = await prisma.brand_analysis_module.updateMany({
    where: {
      analysis_id: jobId,
      status: "running",
      started_at: { lt: moduleStaleCutoff },
    },
    data: {
      status: "failed",
      completed_at: new Date(),
      error: "This step couldn't finish",
    },
  });
  const expiredQueued = await prisma.brand_analysis_module.updateMany({
    where: {
      analysis_id: jobId,
      status: "queued",
      started_at: { lt: queuedStaleCutoff },
    },
    data: {
      status: "failed",
      completed_at: new Date(),
      error: "This step couldn't finish",
    },
  });

  // When stale modules were marked failed their dependents may now be
  // unblocked — schedule them so partial results are still produced.
  if (expiredRunning.count > 0 || expiredQueued.count > 0) {
    try {
      await scheduleReady(jobId);
    } catch (e) {
      console.error(`[analysis] job ${jobId} scheduleReady after expiry`, e);
    }
  }

  const clockStart = job.started_at?.getTime() ?? job.date_added.getTime();
  const jobExpired = Date.now() - clockStart >= JOB_TIMEOUT_MS;

  if (!jobExpired) {
    await finalizeIfDone(jobId);
    return false;
  }

  await prisma.brand_analysis_module.updateMany({
    where: {
      analysis_id: jobId,
      status: { notIn: [...TERMINAL] },
    },
    data: {
      status: "failed",
      completed_at: new Date(),
      error: "This step couldn't finish",
    },
  });
  await finalizeIfDone(jobId);
  return true;
}

/** Re-run only modules that failed. Leaves successful modules alone. */
export async function retryFailedModules(jobId: number) {
  const failed = await prisma.brand_analysis_module.updateMany({
    where: { analysis_id: jobId, status: "failed" },
    data: { status: "pending", error: null, completed_at: null },
  });
  if (failed.count === 0) return { retried: 0 };

  await prisma.brand_analysis.update({
    where: { id: jobId },
    data: { status: "running", completed_at: null, started_at: new Date(), error: null },
  });
  await scheduleReady(jobId);
  return { retried: failed.count };
}

export async function runModuleAndAdvance(jobId: number, module: ModuleName) {
  console.info(`[analysis] job ${jobId} module ${module} starting`);
  if (await expireJobIfNeeded(jobId)) return;

  const analysis = await prisma.brand_analysis.findUnique({
    where: { id: jobId },
  });
  if (!analysis) return;

  const row = await prisma.brand_analysis_module.findFirst({
    where: { analysis_id: jobId, module },
  });
  if (!row) return;
  if (row.status === "done") return;

  // Claim: queued/pending/failed -> running.
  const claimed = await prisma.brand_analysis_module.updateMany({
    where: { id: row.id, status: { in: ["queued", "pending", "failed"] } },
    data: {
      status: "running",
      started_at: new Date(),
      attempts: { increment: 1 },
    },
  });
  if (claimed.count !== 1) return; // someone else is running it

  const startedAt = Date.now();
  try {
    await withTimeout(RUNNERS[module](analysis as brand_analysis), MODULE_TIMEOUT_MS);
    const durationMs = Date.now() - startedAt;
    await prisma.brand_analysis_module.update({
      where: { id: row.id },
      data: { status: "done", completed_at: new Date(), error: null },
    });
    console.info(
      `[analysis] job ${jobId} module ${module} done in ${durationMs}ms`,
    );
  } catch (e) {
    const durationMs = Date.now() - startedAt;
    console.error(
      `[analysis] job ${jobId} module ${module} failed after ${durationMs}ms:`,
      e instanceof Error ? e.message : e,
    );
    await prisma.brand_analysis_module.update({
      where: { id: row.id },
      data: {
        status: "failed",
        completed_at: new Date(),
        error: clientSafeMessage(e),
      },
    });
    // Unblock dependents that treat failed deps as terminal (soft deps).
    try {
      await scheduleReady(jobId);
    } catch (scheduleErr) {
      console.error(`[analysis] job ${jobId} schedule after ${module} fail`, scheduleErr);
    }
  }

  try {
    await scheduleReady(jobId);
    await finalizePartialScores(jobId);
    await finalizeIfDone(jobId);
  } catch (e) {
    console.error(`[analysis] job ${jobId} could not advance after ${module}`);
    console.error(e);
  }
}

/** Write health scores once intelligence is ready (UI can show results before job completes). */
async function finalizePartialScores(jobId: number) {
  const intel = await prisma.brand_analysis_module.findFirst({
    where: { analysis_id: jobId, module: "intelligence", status: "done" },
  });
  if (!intel) return;

  const job = await prisma.brand_analysis.findUnique({
    where: { id: jobId },
    select: { overall_health: true },
  });
  if (job?.overall_health != null) return;

  const scores = await computeScores(jobId);
  await prisma.brand_analysis.update({
    where: { id: jobId },
    data: {
      website_score: scores.website,
      social_score: scores.social,
      referral_score: scores.referral,
      overall_health: scores.overall,
    },
  });
}

/** Recompute health scores + mark the job done/failed once all modules are terminal. */
async function finalizeIfDone(jobId: number) {
  const modules = await prisma.brand_analysis_module.findMany({
    where: { analysis_id: jobId },
  });
  const allTerminal = modules.every((m) => TERMINAL.includes(m.status));
  if (!allTerminal) return;

  const scores = await computeScores(jobId);
  const anyDone = modules.some((m) => m.status === "done");

  const job = await prisma.brand_analysis.findUnique({
    where: { id: jobId },
    select: { started_at: true },
  });
  const elapsedMs = job?.started_at
    ? Date.now() - job.started_at.getTime()
    : null;

  const terminalStatus = anyDone ? "done" : "failed";
  await prisma.brand_analysis.update({
    where: { id: jobId },
    data: {
      status: terminalStatus,
      completed_at: new Date(),
      website_score: scores.website,
      social_score: scores.social,
      referral_score: scores.referral,
      overall_health: scores.overall,
    },
  });

  // Orphan draft cleanup is deferred to sweepStuckModules (cron) so the
  // client poll loop can still read the "failed" status and show results
  // instead of getting a 404 and resetting to the input step.

  if (elapsedMs != null) {
    const timing = modules
      .filter((m) => m.completed_at)
      .map((m) => `${m.module}:${m.completed_at!.toISOString()}`)
      .join(", ");
    console.info(`[analysis] job ${jobId} done in ${elapsedMs}ms (${timing})`);
  }
}

async function computeScores(jobId: number) {
  // One connection per isolate. Parallel reads queue on that connection and
  // the sweeper was dying with a pool timeout on brand_social.
  const crawl = await prisma.brand_crawl.findFirst({
    where: { analysis_id: jobId },
    orderBy: { id: "desc" },
  });
  const socials = await prisma.brand_social.findMany({
    where: { analysis_id: jobId },
  });
  const intel = await prisma.brand_intelligence.findFirst({
    where: { analysis_id: jobId },
    orderBy: { id: "desc" },
  });

  // Website score: completeness of extracted signals.
  let website = 0;
  if (crawl) {
    const checks = [
      !!crawl.title,
      !!crawl.meta_description,
      !!crawl.logo_url,
      !!crawl.primary_cta,
      arrLen(crawl.products) + arrLen(crawl.services) > 0,
      arrLen(crawl.pricing) > 0,
      arrLen(crawl.colors) > 0,
      (crawl.pages_crawled || 0) > 1,
    ];
    website = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  }

  const social = Math.min(100, socials.length * 22);
  const referral = intel?.readiness_score ?? 0;

  const present = [website, social, referral].filter((n) => n > 0);
  const overall = present.length
    ? Math.round(present.reduce((a, b) => a + b, 0) / present.length)
    : 0;

  return { website, social, referral, overall };
}

function arrLen(v: unknown): number {
  return Array.isArray(v) ? v.length : 0;
}

/** Cron sweeper: re-trigger modules that stalled or failed (under the attempt cap). */
export async function sweepStuckModules() {
  const runningCutoff = new Date(Date.now() - 2 * 60 * 1000);
  const queuedCutoff = new Date(Date.now() - 20 * 1000);
  const neverStartedCutoff = new Date(Date.now() - 30 * 1000);

  const neverKicked = await prisma.brand_analysis.findMany({
    where: {
      status: "pending",
      date_added: { lt: neverStartedCutoff },
    },
    orderBy: { id: "asc" },
    select: { id: true },
    take: 5,
  });
  for (const j of neverKicked) {
    await kickoffJob(j.id);
  }

  const stuck = await prisma.brand_analysis_module.findMany({
    where: {
      attempts: { lt: MAX_ATTEMPTS },
      OR: [
        { status: "queued", started_at: { lt: queuedCutoff } },
        { status: "queued", started_at: null },
        { status: "running", started_at: { lt: runningCutoff } },
      ],
    },
    orderBy: { id: "asc" },
    take: 4,
  });

  let retried = 0;
  const touchedJobs = new Set<number>();
  for (const m of stuck) {
    if (!isModuleName(m.module)) continue;
    // Reset to pending so scheduleReady/trigger will re-run it.
    await prisma.brand_analysis_module.updateMany({
      where: { id: m.id },
      data: { status: "pending" },
    });
    touchedJobs.add(m.analysis_id);
    retried++;
  }

  for (const jobId of touchedJobs) {
    await expireJobIfNeeded(jobId);
    await scheduleReady(jobId);
    await finalizeIfDone(jobId);
  }

  // Also finalize jobs whose modules are all terminal but header still running.
  const runningJobs = await prisma.brand_analysis.findMany({
    where: { status: { in: ["pending", "running"] } },
    orderBy: { id: "asc" },
    select: { id: true },
    take: 20,
  });
  for (const j of runningJobs) {
    const expired = await expireJobIfNeeded(j.id);
    if (!expired) await finalizeIfDone(j.id);
  }

  const stalledRunning = await prisma.brand_analysis.findMany({
    where: {
      status: "running",
      started_at: { lt: neverStartedCutoff },
    },
    orderBy: { id: "asc" },
    select: { id: true },
    take: 5,
  });
  for (const j of stalledRunning) {
    await scheduleReady(j.id);
  }

  // Deferred orphan cleanup: remove draft brands from failed jobs whose
  // analysis completed > 5 min ago, so the client poll loop has time to read
  // the "failed" status before the records disappear.
  const ORPHAN_GRACE_MS = 5 * 60 * 1000;
  const orphanCutoff = new Date(Date.now() - ORPHAN_GRACE_MS);
  let orphansCleaned = 0;
  const orphanCandidates = await prisma.brand_analysis.findMany({
    where: {
      status: "failed",
      completed_at: { lt: orphanCutoff },
    },
    select: { id: true },
    orderBy: { id: "desc" },
    take: 20,
  });
  for (const j of orphanCandidates) {
    try {
      const result = await cleanupOrphanDraftFromFailedJob(j.id);
      if (result.removed) orphansCleaned++;
    } catch (err) {
      console.error(`[analysis] orphan cleanup job ${j.id}`, err);
    }
  }

  return {
    retried,
    jobsTouched: touchedJobs.size,
    kickoff: neverKicked.length,
    orphansCleaned,
  };
}
