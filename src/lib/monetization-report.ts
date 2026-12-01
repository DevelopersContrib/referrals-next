/**
 * PM-MON — Monetization report queries for the admin monetization page.
 *
 * Every function is READ-ONLY. No writes, no emails, no PayPal mutations.
 */

import { prisma } from "@/lib/prisma";
import { computeActiveMrr, type PlanPriceInfo } from "@/lib/mrr";
import { monthlyPrice } from "@/lib/revenue";
import { billingPeriod, type BillingPeriod } from "@/lib/billing-period";
import { getExcludedMemberIds } from "@/lib/platform-admin";
import { RF_SITE } from "@/lib/support-types";
import {
  getBrandIntroPaypalPlanId,
  getBrandIntroPriceUsd,
  BRAND_REGULAR_MONTHLY_PRICE_USD,
} from "@/lib/billing-constants";

// ---------------------------------------------------------------------------
// 1. MRR — reuses the existing admin MRR calculation
// ---------------------------------------------------------------------------

export async function getMrr(): Promise<number> {
  const excludeIds = await getExcludedMemberIds();
  return computeActiveMrr({ excludeMemberIds: excludeIds });
}

// ---------------------------------------------------------------------------
// 2. Paid members with time remaining but no active subscription
// ---------------------------------------------------------------------------

export type StrandedMember = {
  memberId: number;
  planId: number;
  planName: string;
  planExpiry: Date;
  monthlyValue: number;
};

export type MissingPlanSubscription = {
  memberId: number;
  agreementId: string;
  referencedPlanId: number;
};

export async function getStrandedSubscribers(): Promise<{
  stranded: StrandedMember[];
  missingPlanRefs: MissingPlanSubscription[];
}> {
  const now = new Date();
  const membersWithTime = await prisma.members.findMany({
    where: { plan_id: { gt: 0 }, plan_expiry: { gt: now } },
    select: { id: true, plan_id: true, plan_expiry: true },
  });

  if (membersWithTime.length === 0)
    return { stranded: [], missingPlanRefs: [] };

  const memberIds = membersWithTime.map((m) => m.id);

  const activeSubs = await prisma.member_plan.findMany({
    where: {
      member_id: { in: memberIds },
      agreement_activate: { not: null },
      agreement_cancel: null,
    },
    select: { member_id: true, payment_id: true, paypal_agreement_id: true },
  });

  const activeSubMemberIds = new Set(activeSubs.map((s) => s.member_id));
  const strandedMembers = membersWithTime.filter(
    (m) => !activeSubMemberIds.has(m.id),
  );

  const planIds = [
    ...new Set([
      ...strandedMembers.map((m) => m.plan_id!),
      ...activeSubs.map((s) => s.payment_id).filter((x): x is number => x != null),
    ]),
  ];

  const plans =
    planIds.length > 0
      ? await prisma.plans.findMany({
          where: { id: { in: planIds } },
          select: { id: true, name: true, price: true, unit: true, days: true },
        })
      : [];
  const planMap = new Map(plans.map((p) => [p.id, p]));

  const stranded: StrandedMember[] = strandedMembers.map((m) => {
    const plan = planMap.get(m.plan_id!);
    return {
      memberId: m.id,
      planId: m.plan_id!,
      planName: plan?.name ?? `Plan #${m.plan_id}`,
      planExpiry: m.plan_expiry!,
      monthlyValue: plan ? monthlyPrice(plan) : 0,
    };
  });

  const missingPlanRefs: MissingPlanSubscription[] = activeSubs
    .filter((s) => s.payment_id != null && !planMap.has(s.payment_id))
    .map((s) => ({
      memberId: s.member_id,
      agreementId: s.paypal_agreement_id ?? "(none)",
      referencedPlanId: s.payment_id!,
    }));

  return { stranded, missingPlanRefs };
}

// ---------------------------------------------------------------------------
// 3. PayPal live cross-check
// ---------------------------------------------------------------------------

export type PaypalCrossCheck =
  | { available: false; reason: string }
  | {
      available: true;
      activeCount: number;
      activeSum: number;
      fromUrlPlan: { count: number; sum: number };
      fromMemberPlan: { count: number; sum: number };
    };

/**
 * Cross-check: GET each active PayPal agreement from both url_plan and
 * member_plan (same sources as computeActiveMrr). url_plan wins on
 * duplicate agreement ids. VNOC brands excluded from url_plan.
 */
export async function getPaypalCrossCheck(): Promise<PaypalCrossCheck> {
  if (process.env.PAYPAL_MODE !== "live") {
    return {
      available: false,
      reason: `PAYPAL_MODE is "${process.env.PAYPAL_MODE ?? "(unset)"}" -- cross-check requires live mode`,
    };
  }

  try {
    const { getAccessToken, getPayPalApiBaseUrl } = await import(
      "@/lib/paypal"
    );
    const token = await getAccessToken();
    const baseUrl = getPayPalApiBaseUrl();

    const excludeIds = await getExcludedMemberIds();

    // Same queries as computeActiveMrr in src/lib/mrr.ts
    const [activeUrlPlans, activeMemberPlans] = await Promise.all([
      prisma.$queryRawUnsafe<
        { paypal_agreement_id: string | null; payment_id: number | null; member_id: number }[]
      >(
        `SELECT up.paypal_agreement_id, up.payment_id, up.member_id
         FROM url_plan up
         JOIN member_urls mu ON mu.id = up.url_id
         WHERE up.agreement_activate IS NOT NULL
           AND up.agreement_cancel IS NULL
           AND (mu.in_vnoc = 0 OR mu.in_vnoc IS NULL)
           AND mu.vnoc_id IS NULL`,
      ),
      prisma.$queryRawUnsafe<
        { paypal_agreement_id: string | null; payment_id: number | null; member_id: number }[]
      >(
        `SELECT mp.paypal_agreement_id, mp.payment_id, mp.member_id
         FROM member_plan mp
         WHERE mp.agreement_activate IS NOT NULL
           AND mp.agreement_cancel IS NULL`,
      ),
    ]);

    const allPlanIds = new Set<number>();
    for (const row of [...activeUrlPlans, ...activeMemberPlans]) {
      if (row.payment_id) allPlanIds.add(row.payment_id);
    }
    const plans =
      allPlanIds.size > 0
        ? await prisma.plans.findMany({
            where: { id: { in: [...allPlanIds] } },
            select: { id: true, price: true, unit: true, days: true },
          })
        : [];
    const planMap = new Map<number, PlanPriceInfo>(
      plans.map((p) => [p.id, p]),
    );

    const excludeSet = new Set(excludeIds);
    const seen = new Set<string>();

    let urlPlanCount = 0;
    let urlPlanSum = 0;
    let memberPlanCount = 0;
    let memberPlanSum = 0;

    type AgreementSource = "url_plan" | "member_plan";
    type SubToCheck = {
      agreementId: string;
      paymentId: number | null;
      source: AgreementSource;
    };

    const toCheck: SubToCheck[] = [];

    // url_plan first (wins on duplicates, same as MRR)
    for (const row of activeUrlPlans) {
      if (excludeSet.has(row.member_id)) continue;
      if (!row.paypal_agreement_id) continue;
      if (seen.has(row.paypal_agreement_id)) continue;
      seen.add(row.paypal_agreement_id);
      toCheck.push({
        agreementId: row.paypal_agreement_id,
        paymentId: row.payment_id,
        source: "url_plan",
      });
    }
    for (const row of activeMemberPlans) {
      if (excludeSet.has(row.member_id)) continue;
      if (!row.paypal_agreement_id) continue;
      if (seen.has(row.paypal_agreement_id)) continue;
      seen.add(row.paypal_agreement_id);
      toCheck.push({
        agreementId: row.paypal_agreement_id,
        paymentId: row.payment_id,
        source: "member_plan",
      });
    }

    for (const sub of toCheck) {
      try {
        const res = await fetch(
          `${baseUrl}/v1/billing/subscriptions/${sub.agreementId}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!res.ok) continue;
        const data = (await res.json()) as { status?: string };
        if (data.status === "ACTIVE") {
          const plan = sub.paymentId
            ? planMap.get(sub.paymentId)
            : undefined;
          const mv = plan ? monthlyPrice(plan) : 0;
          if (sub.source === "url_plan") {
            urlPlanCount++;
            urlPlanSum += mv;
          } else {
            memberPlanCount++;
            memberPlanSum += mv;
          }
        }
      } catch {
        // skip individual fetch failures
      }
    }

    return {
      available: true,
      activeCount: urlPlanCount + memberPlanCount,
      activeSum: Math.round((urlPlanSum + memberPlanSum) * 100) / 100,
      fromUrlPlan: {
        count: urlPlanCount,
        sum: Math.round(urlPlanSum * 100) / 100,
      },
      fromMemberPlan: {
        count: memberPlanCount,
        sum: Math.round(memberPlanSum * 100) / 100,
      },
    };
  } catch (err) {
    return {
      available: false,
      reason: `PayPal API call failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

// ---------------------------------------------------------------------------
// 4. Checkout health (7d + 30d)
// ---------------------------------------------------------------------------

export type CheckoutWindow = {
  label: string;
  sinceDays: number;
  byPlan: {
    planId: number;
    planName: string;
    planPrice: number;
    started: number;
    activated: number;
    abandoned: number;
    cancelled: number;
    failed: number;
  }[];
  totals: {
    started: number;
    activated: number;
    abandoned: number;
    cancelled: number;
    failed: number;
  };
  lastPaymentDate: string | null;
};

export async function getCheckoutHealth(): Promise<CheckoutWindow[]> {
  const windows: { label: string; days: number }[] = [
    { label: "Last 7 days", days: 7 },
    { label: "Last 30 days", days: 30 },
  ];

  const allPlans = await prisma.plans.findMany({
    select: { id: true, name: true, price: true },
  });
  const planMap = new Map(allPlans.map((p) => [p.id, p]));

  const result: CheckoutWindow[] = [];

  for (const w of windows) {
    const since = new Date(Date.now() - w.days * 86_400_000);

    const attempts = await prisma.$queryRawUnsafe<
      { plan_id: number; status: string; cnt: bigint }[]
    >(
      `SELECT plan_id, status, COUNT(*) AS cnt
       FROM billing_checkout_attempts
       WHERE created_at >= ?
       GROUP BY plan_id, status`,
      since,
    );

    const byPlanMap = new Map<
      number,
      { started: number; activated: number; abandoned: number; cancelled: number; failed: number }
    >();

    for (const row of attempts) {
      let entry = byPlanMap.get(row.plan_id);
      if (!entry) {
        entry = { started: 0, activated: 0, abandoned: 0, cancelled: 0, failed: 0 };
        byPlanMap.set(row.plan_id, entry);
      }
      const count = Number(row.cnt);
      entry.started += count;
      const s = row.status.toLowerCase();
      if (s === "activated") entry.activated += count;
      else if (s === "abandoned") entry.abandoned += count;
      else if (s === "cancelled") entry.cancelled += count;
      else if (s === "failed") entry.failed += count;
    }

    const byPlan = [...byPlanMap.entries()].map(([planId, counts]) => {
      const plan = planMap.get(planId);
      return {
        planId,
        planName: plan?.name ?? `Plan #${planId}`,
        planPrice: plan?.price ?? 0,
        ...counts,
      };
    });

    const totals = byPlan.reduce(
      (acc, p) => ({
        started: acc.started + p.started,
        activated: acc.activated + p.activated,
        abandoned: acc.abandoned + p.abandoned,
        cancelled: acc.cancelled + p.cancelled,
        failed: acc.failed + p.failed,
      }),
      { started: 0, activated: 0, abandoned: 0, cancelled: 0, failed: 0 },
    );

    const lastPayment = await prisma.member_payment.findFirst({
      where: { amount: { gt: 0 } },
      orderBy: { datetime_created: "desc" },
      select: { datetime_created: true },
    });

    result.push({
      label: w.label,
      sinceDays: w.days,
      byPlan,
      totals,
      lastPaymentDate: lastPayment
        ? lastPayment.datetime_created.toISOString()
        : null,
    });
  }

  return result;
}

// ---------------------------------------------------------------------------
// 5. Webhook health (30 days)
// ---------------------------------------------------------------------------

export type WebhookHealth = {
  accepted: number;
  rejected: number;
  pending: number;
  byType: { eventType: string; status: string; count: number }[];
  unacceptedPaymentCompleted: {
    id: number;
    eventType: string;
    resourceId: string | null;
    receivedAt: Date;
  }[];
};

export async function getWebhookHealth(): Promise<WebhookHealth> {
  const since = new Date(Date.now() - 30 * 86_400_000);

  const rows = await prisma.$queryRawUnsafe<
    { verification_status: string; processing_status: string; cnt: bigint }[]
  >(
    `SELECT verification_status, processing_status, COUNT(*) AS cnt
     FROM billing_paypal_webhook_events
     WHERE received_at >= ?
     GROUP BY verification_status, processing_status`,
    since,
  );

  let accepted = 0;
  let rejected = 0;
  let pending = 0;

  for (const r of rows) {
    const count = Number(r.cnt);
    if (r.verification_status === "verified") accepted += count;
    else if (r.verification_status === "rejected") rejected += count;
    else pending += count;
  }

  const byTypeRows = await prisma.$queryRawUnsafe<
    { event_type: string | null; verification_status: string; cnt: bigint }[]
  >(
    `SELECT event_type, verification_status, COUNT(*) AS cnt
     FROM billing_paypal_webhook_events
     WHERE received_at >= ?
     GROUP BY event_type, verification_status
     ORDER BY cnt DESC`,
    since,
  );

  const byType = byTypeRows.map((r) => ({
    eventType: r.event_type ?? "(unknown)",
    status: r.verification_status,
    count: Number(r.cnt),
  }));

  // Find payment-completed rejections with no accepted copy
  const rejectedPayments = await prisma.$queryRawUnsafe<
    {
      id: bigint;
      event_type: string | null;
      resource_id: string | null;
      received_at: Date;
    }[]
  >(
    `SELECT w.id, w.event_type, w.resource_id, w.received_at
     FROM billing_paypal_webhook_events w
     WHERE w.received_at >= ?
       AND w.verification_status = 'rejected'
       AND w.event_type LIKE '%PAYMENT%COMPLETED%'
       AND NOT EXISTS (
         SELECT 1 FROM billing_paypal_webhook_events a
         WHERE a.resource_id = w.resource_id
           AND a.verification_status = 'verified'
       )
     ORDER BY w.received_at DESC`,
    since,
  );

  return {
    accepted,
    rejected,
    pending,
    byType,
    unacceptedPaymentCompleted: rejectedPayments.map((r) => ({
      id: Number(r.id),
      eventType: r.event_type ?? "(unknown)",
      resourceId: r.resource_id,
      receivedAt: r.received_at,
    })),
  };
}

// ---------------------------------------------------------------------------
// 6. Unpaid brand owners
// ---------------------------------------------------------------------------

export type UnpaidBrandStats = {
  ownerCount: number;
  brandCount: number;
  ownersLast30d: number;
  ownersLast90d: number;
  outlierThreshold: number;
  outlierOwnerCount: number;
  outlierBrandCount: number;
  excludingOutliers: {
    ownerCount: number;
    brandCount: number;
    ownersLast30d: number;
    ownersLast90d: number;
  };
};

/**
 * Unpaid brand owners: not a network brand, paid time expired or never started,
 * no completed payment for that brand. Matches scripts/winback-unpaid-brands.ts
 * but runs indexed SQL instead of N+1 loops.
 *
 * Outlier rule: any single owner with more brands than `outlierThreshold`
 * (99th percentile brand count * 10, minimum 100).
 */
export async function getUnpaidBrandStats(): Promise<UnpaidBrandStats> {
  const now = new Date();
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000);
  const ninetyDaysAgo = new Date(Date.now() - 90 * 86_400_000);

  // All non-VNOC brands that are unpaid (expired or never had a plan)
  const unpaidBrands = await prisma.$queryRawUnsafe<
    { member_id: number; brand_count: bigint; signup_date: Date }[]
  >(
    `SELECT mu.member_id, COUNT(mu.id) AS brand_count, m.date_signedup AS signup_date
     FROM member_urls mu
     JOIN members m ON m.id = mu.member_id
     WHERE (mu.in_vnoc = 0 OR mu.in_vnoc IS NULL)
       AND mu.vnoc_id IS NULL
       AND (mu.plan_expiry IS NULL OR mu.plan_expiry <= ?)
       AND NOT EXISTS (
         SELECT 1 FROM member_payment mp
         WHERE mp.member_id = mu.member_id
           AND mp.url_id = mu.id
           AND mp.status = 'completed'
       )
     GROUP BY mu.member_id, m.date_signedup`,
    now,
  );

  const ownerCount = unpaidBrands.length;
  const brandCount = unpaidBrands.reduce(
    (sum, r) => sum + Number(r.brand_count),
    0,
  );
  const ownersLast30d = unpaidBrands.filter(
    (r) => r.signup_date >= thirtyDaysAgo,
  ).length;
  const ownersLast90d = unpaidBrands.filter(
    (r) => r.signup_date >= ninetyDaysAgo,
  ).length;

  // Outlier detection: any owner with brands > 99th pct * 10 (min 100)
  const brandCounts = unpaidBrands
    .map((r) => Number(r.brand_count))
    .sort((a, b) => a - b);
  const p99 =
    brandCounts.length > 0
      ? brandCounts[Math.floor(brandCounts.length * 0.99)]
      : 0;
  const outlierThreshold = Math.max(100, p99 * 10);

  const nonOutliers = unpaidBrands.filter(
    (r) => Number(r.brand_count) <= outlierThreshold,
  );

  const outlierOwners = unpaidBrands.filter(
    (r) => Number(r.brand_count) > outlierThreshold,
  );

  return {
    ownerCount,
    brandCount,
    ownersLast30d,
    ownersLast90d,
    outlierThreshold,
    outlierOwnerCount: outlierOwners.length,
    outlierBrandCount: outlierOwners.reduce(
      (sum, r) => sum + Number(r.brand_count),
      0,
    ),
    excludingOutliers: {
      ownerCount: nonOutliers.length,
      brandCount: nonOutliers.reduce(
        (sum, r) => sum + Number(r.brand_count),
        0,
      ),
      ownersLast30d: nonOutliers.filter(
        (r) => r.signup_date >= thirtyDaysAgo,
      ).length,
      ownersLast90d: nonOutliers.filter(
        (r) => r.signup_date >= ninetyDaysAgo,
      ).length,
    },
  };
}

// ---------------------------------------------------------------------------
// 7. Orphan payments
// ---------------------------------------------------------------------------

export type OrphanPaymentStats = {
  count: number;
  totalUsd: number;
};

/**
 * Orphan payments: member_payment rows with no url_id (not linked to a brand),
 * positive amount, whose transaction_id doesn't match any url_plan.
 * Matches scripts/orphan-payments.ts logic.
 */
export async function getOrphanPaymentStats(): Promise<OrphanPaymentStats> {
  const result = await prisma.$queryRawUnsafe<
    { cnt: bigint; total: number }[]
  >(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(mp.amount), 0) AS total
     FROM member_payment mp
     WHERE mp.url_id IS NULL
       AND mp.amount > 0
       AND (
         mp.transaction_id IS NULL
         OR NOT EXISTS (
           SELECT 1 FROM url_plan up
           WHERE up.paypal_agreement_id = mp.transaction_id
         )
       )`,
  );

  return {
    count: Number(result[0]?.cnt ?? 0),
    totalUsd: Math.round((result[0]?.total ?? 0) * 100) / 100,
  };
}

// ---------------------------------------------------------------------------
// 8. Subscribers by plan (from DB, no PayPal call)
// ---------------------------------------------------------------------------

export type PlanSubscriberCount = {
  planId: number;
  planName: string;
  count: number;
  /** annual or monthly — yearly plans stay yearly; nobody is moved. */
  period: BillingPeriod;
  monthlyRevenue: number;
};

export async function getSubscribersByPlanCounts(): Promise<
  PlanSubscriberCount[]
> {
  const excludeIds = await getExcludedMemberIds();
  const now = new Date();

  const idNotIn =
    excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {};

  const groups = await prisma.members.groupBy({
    by: ["plan_id"],
    where: { plan_id: { gt: 0 }, plan_expiry: { gt: now }, ...idNotIn },
    _count: { _all: true },
  });

  const planIds = groups
    .map((g) => g.plan_id)
    .filter((x): x is number => x != null);
  const plans =
    planIds.length > 0
      ? await prisma.plans.findMany({
          where: { id: { in: planIds } },
          select: { id: true, name: true, price: true, unit: true, days: true },
        })
      : [];
  const planMap = new Map(plans.map((p) => [p.id, p]));

  return groups
    .filter((g) => g.plan_id != null)
    .map((g) => {
      const plan = planMap.get(g.plan_id!);
      return {
        planId: g.plan_id!,
        planName: plan?.name ?? `Plan #${g.plan_id}`,
        count: g._count._all,
        period: billingPeriod(plan ?? { unit: "month", days: 30 }),
        monthlyRevenue: Math.round(
          g._count._all * (plan ? monthlyPrice(plan) : 0) * 100,
        ) / 100,
      };
    })
    .sort((a, b) => b.count - a.count);
}

// ---------------------------------------------------------------------------
// 9. Brand intro trial subscribers
// ---------------------------------------------------------------------------

export type IntroTrialStats =
  | { enabled: false }
  | {
      enabled: true;
      trialCount: number;
      introPriceUsd: number;
      regularPriceUsd: number;
      mrrAdjustment: number;
    };

/**
 * When the $1 intro offer is active, count how many subscribers are still in
 * their first billing month (trial). Their MRR in the main number is counted
 * at the regular $9 rate; this section shows the adjustment.
 */
export async function getIntroTrialStats(): Promise<IntroTrialStats> {
  const introPaypalPlanId = getBrandIntroPaypalPlanId();
  if (!introPaypalPlanId) return { enabled: false };

  const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000);
  const excludeIds = await getExcludedMemberIds();

  const trialRows = await prisma.member_plan.findMany({
    where: {
      paypal_plan_id: introPaypalPlanId,
      agreement_activate: { not: null },
      agreement_cancel: null,
      date_added: { gte: thirtyDaysAgo },
      ...(excludeIds.length > 0
        ? { member_id: { notIn: excludeIds } }
        : {}),
    },
    select: { id: true },
  });

  const introPrice = getBrandIntroPriceUsd();
  const trialCount = trialRows.length;
  const mrrAdjustment = trialCount * (BRAND_REGULAR_MONTHLY_PRICE_USD - introPrice);

  return {
    enabled: true,
    trialCount,
    introPriceUsd: introPrice,
    regularPriceUsd: BRAND_REGULAR_MONTHLY_PRICE_USD,
    mrrAdjustment: Math.round(mrrAdjustment * 100) / 100,
  };
}

// ---------------------------------------------------------------------------
// 10. Support replied / still waiting
// ---------------------------------------------------------------------------

export type SupportSummary =
  | {
      available: true;
      needsHuman: number;
      open: number;
      replied: number;
      total: number;
    }
  | { available: false; reason: string };

export async function getSupportSummary(): Promise<SupportSummary> {
  try {
    const [needsHuman, open, replied, total] = await Promise.all([
      prisma.support_tickets.count({
        where: { site: RF_SITE, status: "waiting_on_staff" },
      }),
      prisma.support_tickets.count({
        where: { site: RF_SITE, status: "open" },
      }),
      prisma.support_tickets.count({
        where: {
          site: RF_SITE,
          status: { in: ["waiting_on_contractor", "resolved", "closed"] },
        },
      }),
      prisma.support_tickets.count({ where: { site: RF_SITE } }),
    ]);
    return { available: true, needsHuman, open, replied, total };
  } catch {
    return {
      available: false,
      reason: "Support ticket table query failed",
    };
  }
}
