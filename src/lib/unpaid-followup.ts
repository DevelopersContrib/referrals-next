/**
 * B8 — Follow-up email series for unpaid brand owners.
 *
 * Steps: day0, day1, day3, day7 (time-based), abandoned (after checkout abandonment).
 * Safety: the job is a no-op unless UNPAID_FOLLOWUP_EMAILS_ENABLED=true.
 */

import type { PrismaClient } from "@prisma/client";
import { sendEmail } from "@/lib/ses";
import {
  BRAND_MONTHLY_PLAN_ID,
  PLAN_PUBLIC_NAME,
  UNLIMITED_PLAN_ID,
} from "@/lib/billing-constants";
import { buildBrandedEngagementEmail } from "@/lib/engagement-email-templates";
import { buildReminderUnsubscribeUrl } from "@/lib/email-unsubscribe";

function isPrismaMissingTableOrColumn(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code = (err as { code?: string }).code;
  return code === "P2021" || code === "P2022";
}

// ─── Config ──────────────────────────────────────────────────────────────────

const DEFAULT_CUTOFF_DAYS = 30;
const DEFAULT_PER_RUN_CAP = 200;
const DEFAULT_ABANDONED_WINDOW_DAYS = 14;

export function getCutoffDays(): number {
  const env = process.env.UNPAID_FOLLOWUP_CUTOFF_DAYS;
  if (env) {
    const parsed = parseInt(env, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return DEFAULT_CUTOFF_DAYS;
}

export function getPerRunCap(): number {
  const env = process.env.UNPAID_FOLLOWUP_PER_RUN_CAP;
  if (env) {
    const parsed = parseInt(env, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return DEFAULT_PER_RUN_CAP;
}

export function getAbandonedWindowDays(): number {
  const env = process.env.UNPAID_FOLLOWUP_ABANDONED_WINDOW_DAYS;
  if (env) {
    const parsed = parseInt(env, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return DEFAULT_ABANDONED_WINDOW_DAYS;
}

// ─── Types ───────────────────────────────────────────────────────────────────

export type FollowupStep = "day0" | "day1" | "day3" | "day7" | "abandoned";

export interface FollowupCandidate {
  memberId: number;
  memberName: string;
  memberEmail: string;
  brandId: number;
  brandDomain: string;
  step: FollowupStep;
}

export interface FollowupResult {
  dryRun: boolean;
  evaluated: number;
  sent: number;
  skipped: number;
  errors: number;
  details: {
    memberId: number;
    brandId: number;
    step: FollowupStep;
    action: "sent" | "skipped" | "error" | "dry_run";
    reason?: string;
  }[];
}

// ─── Email copy ──────────────────────────────────────────────────────────────

function checkoutUrl(brandId: number, planId: number = BRAND_MONTHLY_PLAN_ID): string {
  return `{{siteUrl}}/billing/plan/${planId}?brandId=${brandId}`;
}

interface EmailDraft {
  subject: string;
  heading: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaHref: string;
}

export function getFollowupEmailDraft(
  step: FollowupStep,
  brandDomain: string,
  brandId: number,
): EmailDraft {
  const planName = PLAN_PUBLIC_NAME[BRAND_MONTHLY_PLAN_ID] ?? "Brand, monthly";
  const href = checkoutUrl(brandId);

  switch (step) {
    case "day0":
      return {
        subject: `{{firstname}}, publish ${brandDomain} and start getting signups`,
        heading: `${brandDomain} is set up — make it live`,
        bodyHtml: [
          `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#44403c;">Hi {{firstname}} — you created <strong>${brandDomain}</strong> on Referrals.com. Right now it's private, so nobody can join your referral program.</p>`,
          `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#44403c;">Publish it for <strong>$9/mo</strong> (${planName}) and your campaigns go live immediately. Cancel anytime.</p>`,
        ].join(""),
        ctaLabel: `Publish ${brandDomain} — $9/mo →`,
        ctaHref: href,
      };
    case "day1":
      return {
        subject: `Quick reminder: ${brandDomain} is still private`,
        heading: "Your brand is waiting",
        bodyHtml: [
          `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#44403c;">Hi {{firstname}} — just a quick note: <strong>${brandDomain}</strong> is still set to private on Referrals.com.</p>`,
          `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#44403c;">Publish for <strong>$9/mo</strong> and people can start signing up for your referral program today.</p>`,
        ].join(""),
        ctaLabel: `Publish ${brandDomain} →`,
        ctaHref: href,
      };
    case "day3":
      return {
        subject: `${brandDomain} — ready when you are`,
        heading: "Your referral program is ready to go",
        bodyHtml: [
          `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#44403c;">Hi {{firstname}} — everything is set up for <strong>${brandDomain}</strong>. The only thing left is to publish.</p>`,
          `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#44403c;">Once you do, your campaigns, widgets, and referral links go live. <strong>$9/mo</strong>, cancel anytime.</p>`,
          `<p style="margin:0 0 12px;padding:14px;background:#fff5f5;border:1px solid #ffe4e6;border-radius:10px;font-size:15px;line-height:1.55;color:#44403c;"><strong style="color:#ff646c;">Tip</strong><br/>Most brand owners publish within 48 hours of setting up. Your competitors aren't waiting.</p>`,
        ].join(""),
        ctaLabel: `Go live — $9/mo →`,
        ctaHref: href,
      };
    case "day7":
      return {
        subject: `Last check-in: ${brandDomain} is still unpublished`,
        heading: "One week in — still private",
        bodyHtml: [
          `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#44403c;">Hi {{firstname}} — it's been about a week since you created <strong>${brandDomain}</strong>. It's still private, which means nobody can join your referral program yet.</p>`,
          `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#44403c;">We'll stop emailing you about this, but the offer stands: <strong>$9/mo</strong> to publish, cancel anytime.</p>`,
        ].join(""),
        ctaLabel: `Publish ${brandDomain} →`,
        ctaHref: href,
      };
    case "abandoned":
      return {
        subject: `You didn't finish checking out for ${brandDomain}`,
        heading: "Pick up where you left off",
        bodyHtml: [
          `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#44403c;">Hi {{firstname}} — it looks like you started checking out for <strong>${brandDomain}</strong> but didn't finish.</p>`,
          `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#44403c;">No worries — your brand is saved and ready. Publish for <strong>$9/mo</strong> whenever you're ready.</p>`,
        ].join(""),
        ctaLabel: `Complete checkout →`,
        ctaHref: href,
      };
  }
}

// ─── Step selection ──────────────────────────────────────────────────────────

const TIME_STEPS: { step: FollowupStep; minAgeDays: number }[] = [
  { step: "day0", minAgeDays: 0 },
  { step: "day1", minAgeDays: 1 },
  { step: "day3", minAgeDays: 3 },
  { step: "day7", minAgeDays: 7 },
];

export function pickTimeStep(brandCreatedAt: Date, now: Date): FollowupStep | null {
  const ageDays = (now.getTime() - brandCreatedAt.getTime()) / (1000 * 60 * 60 * 24);
  let best: FollowupStep | null = null;
  for (const { step, minAgeDays } of TIME_STEPS) {
    if (ageDays >= minAgeDays) best = step;
  }
  return best;
}

// ─── Feature flag ────────────────────────────────────────────────────────────

export function isFollowupEnabled(): boolean {
  return process.env.UNPAID_FOLLOWUP_EMAILS_ENABLED === "true";
}

// ─── Who never gets one ──────────────────────────────────────────────────────

/** Row step that marks a member who clicked "stop these emails" (brand_id 0). */
export const FOLLOWUP_UNSUBSCRIBED_STEP = "unsubscribed";

/** Big platforms people type in as "their" brand; nobody here owns them. */
const PLATFORM_DOMAINS = [
  "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com",
  "facebook.com", "instagram.com", "tiktok.com", "youtube.com", "twitter.com", "x.com",
  "linkedin.com", "whatsapp.com", "t.me", "telegram.org", "google.com", "amazon.com",
  "example.com", "yourbrand.com", "test.com", "localhost",
];

/** Why a brand domain is not worth a reminder (not a real site of theirs), or null. */
export function junkBrandDomainReason(domain: string | null | undefined): string | null {
  const d = (domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  if (!d) return "empty";
  if (d.endsWith(".") || !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(d)) return "not_a_domain";
  if (PLATFORM_DOMAINS.some((p) => d === p || d.endsWith(`.${p}`))) return "platform_domain";
  if (/^(local|test|demo|sample)\./.test(d)) return "test_domain";
  return null;
}

// ─── Core logic ──────────────────────────────────────────────────────────────

type FollowupPrisma = Pick<
  PrismaClient,
  "member_urls" | "members" | "url_plan" | "billing_checkout_attempts" | "unpaid_followup_sends" | "plans"
>;

/**
 * Check if a brand is covered by an active account-level plan (Agency/Unlimited).
 * Mirrors the logic from getBrandEntitlement in member-subscription.ts.
 */
async function isBrandCoveredByAccountPlan(
  prisma: FollowupPrisma,
  brandId: number,
  memberId: number,
): Promise<boolean> {
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { plan_id: true, plan_expiry: true },
  });
  const planId = member?.plan_id && member.plan_id > 0 ? member.plan_id : null;
  const expiry = member?.plan_expiry ? new Date(member.plan_expiry) : null;
  if (!planId || !expiry || expiry.getTime() <= Date.now()) return false;

  if (planId === UNLIMITED_PLAN_ID) return true;

  const plan = await prisma.plans.findUnique({
    where: { id: planId },
    select: { price: true, no_of_domains: true },
  });
  if (!plan || (plan.price ?? 0) <= 0) return false;
  const domains = plan.no_of_domains ?? 1;
  if (domains === 1) return false;

  const brands = await prisma.member_urls.findMany({
    where: { member_id: memberId },
    orderBy: { date_added: "asc" },
    select: { id: true, in_vnoc: true, vnoc_id: true },
  });
  const countable = brands.filter(
    (b) => !Boolean(b.in_vnoc) && b.vnoc_id == null,
  );
  const cap =
    plan.no_of_domains != null && plan.no_of_domains > 0
      ? plan.no_of_domains
      : Number.POSITIVE_INFINITY;
  const index = countable.findIndex((b) => b.id === brandId);
  return index >= 0 && index < cap;
}

/**
 * Determine if a brand is truly unpaid using the same entitlement logic as
 * getBrandEntitlement: active url_plan with a future plan_expiry and
 * price > 0, or covered by an account-level plan.
 */
export async function isBrandEntitledPaid(
  prisma: FollowupPrisma,
  brandId: number,
  memberId: number,
  brandPlanExpiry: Date | null,
): Promise<boolean> {
  // Per-brand paid: active plan_expiry + url_plan with price > 0
  if (brandPlanExpiry && brandPlanExpiry.getTime() > Date.now()) {
    const urlPlan = await prisma.url_plan.findFirst({
      where: { url_id: brandId },
      orderBy: { id: "desc" },
      select: { payment_id: true },
    });
    const planId = urlPlan?.payment_id ?? null;
    if (planId) {
      const plan = await prisma.plans.findUnique({
        where: { id: planId },
        select: { price: true },
      });
      if ((plan?.price ?? 0) > 0) return true;
    }
  }

  // Account-level plan coverage
  return isBrandCoveredByAccountPlan(prisma, brandId, memberId);
}

/**
 * Find unpaid, non-VNOC brands whose owner hasn't received a given step yet.
 * Now with:
 * - Date cutoff: only brands created within the last N days (default 30)
 * - Per-run cap: maximum brands returned (default 200)
 * - Proper entitlement check matching getBrandEntitlement logic
 */
async function findUnpaidBrands(
  prisma: FollowupPrisma,
  options?: { now?: Date },
): Promise<
  {
    brandId: number;
    brandDomain: string;
    brandCreatedAt: Date;
    memberId: number;
    memberName: string;
    memberEmail: string;
  }[]
> {
  const now = options?.now ?? new Date();
  const cutoffDays = getCutoffDays();
  const cap = getPerRunCap();

  const cutoffDate = new Date(now.getTime() - cutoffDays * 24 * 60 * 60 * 1000);

  const brands = await prisma.member_urls.findMany({
    where: {
      in_vnoc: { not: true },
      vnoc_id: { equals: null },
      date_added: { gte: cutoffDate },
    },
    select: {
      id: true,
      domain: true,
      member_id: true,
      date_added: true,
      plan_expiry: true,
    },
    orderBy: { date_added: "desc" },
  });

  // Filter to truly unpaid brands using entitlement logic
  const unpaid: typeof brands = [];
  for (const b of brands) {
    if (unpaid.length >= cap) break;
    const paid = await isBrandEntitledPaid(
      prisma,
      b.id,
      b.member_id,
      b.plan_expiry,
    );
    if (!paid) unpaid.push(b);
  }

  const memberIds = [...new Set(unpaid.map((b) => b.member_id))];
  const members = await prisma.members.findMany({
    // Verified people only; never our own team or admins.
    where: { id: { in: memberIds }, is_verified: true, is_team: false, NOT: { is_admin: true } },
    select: { id: true, name: true, email: true },
  });
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const unsubscribed = new Set(
    (
      await prisma.unpaid_followup_sends
        .findMany({
          where: { member_id: { in: memberIds }, step: FOLLOWUP_UNSUBSCRIBED_STEP },
          select: { member_id: true },
        })
        .catch((err: unknown) => {
          if (isPrismaMissingTableOrColumn(err)) return [];
          throw err;
        })
    ).map((r) => r.member_id),
  );

  return unpaid
    .map((b) => {
      const m = memberMap.get(b.member_id);
      if (!m || !m.email || unsubscribed.has(m.id)) return null;
      if (junkBrandDomainReason(b.domain)) return null;
      return {
        brandId: b.id,
        brandDomain: b.domain,
        brandCreatedAt: b.date_added,
        memberId: m.id,
        memberName: m.name || "there",
        memberEmail: m.email,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x != null);
}

async function findAbandonedCheckoutBrands(
  prisma: FollowupPrisma,
  options?: { now?: Date },
): Promise<{ memberId: number; brandId: number }[]> {
  const now = options?.now ?? new Date();
  const windowDays = getAbandonedWindowDays();
  const windowStart = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);

  const abandoned = await prisma.billing_checkout_attempts.findMany({
    where: {
      status: "abandoned",
      brand_id: { not: null },
      created_at: { gte: windowStart },
    },
    select: { member_id: true, brand_id: true },
    distinct: ["member_id", "brand_id"],
  });
  return abandoned
    .filter((a): a is typeof a & { brand_id: number } => a.brand_id != null)
    .map((a) => ({ memberId: a.member_id, brandId: a.brand_id }));
}

async function alreadySent(
  prisma: FollowupPrisma,
  memberId: number,
  brandId: number,
  step: FollowupStep,
): Promise<boolean> {
  try {
    // Dry-run rows only record who would have been emailed; they must not
    // stop the real email once sending is switched on.
    const count = await prisma.unpaid_followup_sends.count({
      where: { member_id: memberId, brand_id: brandId, step, dry_run: false },
    });
    return count > 0;
  } catch (err: unknown) {
    if (isPrismaMissingTableOrColumn(err)) {
      console.warn(`[unpaid-followup] unpaid_followup_sends table/column missing — skipping dedup check`);
      return false;
    }
    throw err;
  }
}

async function recordSend(
  prisma: FollowupPrisma,
  memberId: number,
  brandId: number,
  step: FollowupStep,
  dryRun: boolean,
): Promise<void> {
  try {
    // One row per member/brand/step: a real send replaces an earlier dry-run row.
    await prisma.unpaid_followup_sends.upsert({
      where: {
        member_id_brand_id_step: { member_id: memberId, brand_id: brandId, step },
      },
      create: {
        member_id: memberId,
        brand_id: brandId,
        step,
        dry_run: dryRun,
      },
      update: dryRun ? {} : { dry_run: false, sent_at: new Date() },
    });
  } catch (err: unknown) {
    if (isPrismaMissingTableOrColumn(err)) {
      console.warn(`[unpaid-followup] unpaid_followup_sends table/column missing — skipping record`);
      return;
    }
    throw err;
  }
}

function renderEmail(
  draft: EmailDraft,
  firstName: string,
  siteUrl: string,
  unsubscribeUrl?: string,
): { subject: string; html: string } {
  const subject = draft.subject
    .replace(/\{\{firstname\}\}/g, firstName);
  const bodyHtml = draft.bodyHtml
    .replace(/\{\{firstname\}\}/g, firstName);
  const ctaHref = draft.ctaHref
    .replace(/\{\{siteUrl\}\}/g, siteUrl);

  let html = buildBrandedEngagementEmail({
    heading: draft.heading.replace(/\{\{firstname\}\}/g, firstName),
    bodyHtml: bodyHtml.replace(/\{\{siteUrl\}\}/g, siteUrl),
    ctaLabel: draft.ctaLabel,
    ctaHref,
  }).replace(/\{\{siteUrl\}\}/g, siteUrl);

  if (unsubscribeUrl) {
    html += `
<div style="max-width:560px;margin:0 auto;padding:14px 24px;text-align:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#a8a29e;">
  You're getting this because you added a brand on Referrals.com.
  <a href="${unsubscribeUrl}" style="color:#78716c;">Stop these reminders</a>
</div>`;
  }

  return { subject, html };
}

/** Render one reminder exactly as it would be sent (for previews and test sends). */
export function renderFollowupEmail(opts: {
  step: FollowupStep;
  brandDomain: string;
  brandId: number;
  firstName: string;
  memberId: number;
  email: string;
  siteUrl?: string;
}): { subject: string; html: string } {
  const siteUrl = opts.siteUrl || process.env.NEXT_PUBLIC_APP_URL || "https://referrals.com";
  return renderEmail(
    getFollowupEmailDraft(opts.step, opts.brandDomain, opts.brandId),
    opts.firstName,
    siteUrl,
    buildReminderUnsubscribeUrl(opts.memberId, opts.email),
  );
}

type UnpaidBrand = Awaited<ReturnType<typeof findUnpaidBrands>>[number];

export async function runUnpaidFollowup(
  prisma: FollowupPrisma,
  options?: { dryRun?: boolean; now?: Date },
): Promise<FollowupResult> {
  const dryRun = options?.dryRun ?? !isFollowupEnabled();
  const now = options?.now ?? new Date();
  const siteUrl = process.env.NEXT_PUBLIC_APP_URL || "https://referrals.com";

  const result: FollowupResult = {
    dryRun,
    evaluated: 0,
    sent: 0,
    skipped: 0,
    errors: 0,
    details: [],
  };

  // Never send real email without the table that stops repeats; otherwise
  // the same email would go out every day.
  if (!dryRun) {
    try {
      await prisma.unpaid_followup_sends.count({ where: { id: 0 } });
    } catch (err: unknown) {
      if (isPrismaMissingTableOrColumn(err)) {
        throw new Error("unpaid_followup_sends table is missing; refusing to send follow-up emails");
      }
      throw err;
    }
  }

  const unpaidBrands = await findUnpaidBrands(prisma, { now });
  const abandonedPairs = await findAbandonedCheckoutBrands(prisma, { now });
  const abandonedKeys = new Set(abandonedPairs.map((a) => `${a.memberId}:${a.brandId}`));

  // One brand per person: the one they tried to pay for, else their newest.
  // Without this, someone with three brands gets three emails a day.
  const primary = new Map<number, UnpaidBrand>();
  for (const b of unpaidBrands) {
    const cur = primary.get(b.memberId);
    const abandoned = abandonedKeys.has(`${b.memberId}:${b.brandId}`);
    const curAbandoned = cur ? abandonedKeys.has(`${cur.memberId}:${cur.brandId}`) : false;
    if (!cur || (abandoned && !curAbandoned) || (abandoned === curAbandoned && b.brandCreatedAt > cur.brandCreatedAt)) {
      primary.set(b.memberId, b);
    }
  }

  // At most one email per person per run. "Didn't finish checkout" goes first.
  for (const brand of primary.values()) {
    const steps: FollowupStep[] = [];
    if (abandonedKeys.has(`${brand.memberId}:${brand.brandId}`)) steps.push("abandoned");
    const timeStep = pickTimeStep(brand.brandCreatedAt, now);
    if (timeStep) steps.push(timeStep);

    for (const step of steps) {
      result.evaluated++;

      if (await alreadySent(prisma, brand.memberId, brand.brandId, step)) {
        result.skipped++;
        result.details.push({
          memberId: brand.memberId,
          brandId: brand.brandId,
          step,
          action: "skipped",
          reason: "already_sent",
        });
        continue;
      }

      if (dryRun) {
        await recordSend(prisma, brand.memberId, brand.brandId, step, true);
        result.sent++;
        result.details.push({ memberId: brand.memberId, brandId: brand.brandId, step, action: "dry_run" });
        break;
      }

      try {
        const firstName = brand.memberName.split(/\s/)[0] || "there";
        const { subject, html } = renderEmail(
          getFollowupEmailDraft(step, brand.brandDomain, brand.brandId),
          firstName,
          siteUrl,
          buildReminderUnsubscribeUrl(brand.memberId, brand.memberEmail),
        );
        await sendEmail({
          to: brand.memberEmail,
          subject,
          fromName: "Referrals.com",
          html,
        });
        await recordSend(prisma, brand.memberId, brand.brandId, step, false);
        result.sent++;
        result.details.push({ memberId: brand.memberId, brandId: brand.brandId, step, action: "sent" });
      } catch (err) {
        console.error(`[unpaid-followup] failed to send ${step} to member ${brand.memberId}:`, err);
        result.errors++;
        result.details.push({
          memberId: brand.memberId,
          brandId: brand.brandId,
          step,
          action: "error",
          reason: err instanceof Error ? err.message : "unknown",
        });
      }
      break;
    }
  }

  return result;
}

/** Record that this member asked to stop the reminders. Safe to call twice. */
export async function unsubscribeFromFollowups(
  prisma: Pick<PrismaClient, "unpaid_followup_sends">,
  memberId: number,
): Promise<void> {
  await prisma.unpaid_followup_sends.upsert({
    where: {
      member_id_brand_id_step: { member_id: memberId, brand_id: 0, step: FOLLOWUP_UNSUBSCRIBED_STEP },
    },
    create: { member_id: memberId, brand_id: 0, step: FOLLOWUP_UNSUBSCRIBED_STEP, dry_run: false },
    update: {},
  });
}
