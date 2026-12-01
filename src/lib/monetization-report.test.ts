/**
 * PM-MON — Tests for monetization report query helpers.
 *
 * Covers:
 *  - MRR reuse (delegates to computeActiveMrr)
 *  - Unpaid brand owner definition (non-VNOC, expired/no plan, no completed payment)
 *  - Orphan payment definition (no url_id, positive amount, no matching url_plan)
 *  - Checkout outcome grouping (statuses from billing_checkout_attempts)
 *  - PayPal cross-check skipped when PAYPAL_MODE is not "live"
 *  - Webhook verification_status uses DB values ("verified"/"rejected", not "SUCCESS")
 *  - Support summary from support_tickets
 */

import { describe, it, expect, vi, afterEach } from "vitest";

// ── Prisma mock ────────────────────────────────────────────────────

const membersCount = vi.fn();
const membersFindMany = vi.fn();
const membersGroupBy = vi.fn();
const memberPlanFindMany = vi.fn();
const memberPlanCount = vi.fn();
const plansFindMany = vi.fn();
const supportTicketsCount = vi.fn();
const queryRawUnsafe = vi.fn();
const queryRaw = vi.fn();
const memberPaymentFindFirst = vi.fn();
const memberPaymentFindMany = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    members: {
      count: (...a: unknown[]) => membersCount(...a),
      findMany: (...a: unknown[]) => membersFindMany(...a),
      groupBy: (...a: unknown[]) => membersGroupBy(...a),
    },
    member_plan: {
      findMany: (...a: unknown[]) => memberPlanFindMany(...a),
      count: (...a: unknown[]) => memberPlanCount(...a),
    },
    member_urls: { findMany: vi.fn() },
    plans: { findMany: (...a: unknown[]) => plansFindMany(...a) },
    url_plan: { findMany: vi.fn() },
    member_payment: {
      findFirst: (...a: unknown[]) => memberPaymentFindFirst(...a),
      findMany: (...a: unknown[]) => memberPaymentFindMany(...a),
    },
    support_tickets: { count: (...a: unknown[]) => supportTicketsCount(...a) },
    $queryRawUnsafe: (...a: unknown[]) => queryRawUnsafe(...a),
    $queryRaw: (...a: unknown[]) => queryRaw(...a),
  },
}));

vi.mock("@/lib/mrr", () => ({
  computeActiveMrr: vi.fn(() => 42.5),
}));

vi.mock("@/lib/revenue", () => ({
  monthlyPrice: vi.fn((plan: { price?: number; unit?: string; days?: number }) => {
    const price = plan.price ?? 0;
    const unit = (plan.unit || "month").toLowerCase();
    const days = plan.days ?? 0;
    if (unit.includes("year") || days >= 360) return price / 12;
    return price;
  }),
}));

vi.mock("@/lib/platform-admin", () => ({
  getExcludedMemberIds: vi.fn(() => []),
}));

vi.mock("@/lib/support-types", () => ({
  RF_SITE: "referrals",
}));

vi.mock("@/lib/paypal", () => ({
  getAccessToken: vi.fn(() => "test-token"),
  getPayPalApiBaseUrl: vi.fn(() => "https://api-m.paypal.com"),
}));

// ── Tests ──────────────────────────────────────────────────────────

describe("getMrr", () => {
  afterEach(() => vi.restoreAllMocks());

  it("delegates to computeActiveMrr with excluded member ids", async () => {
    const { getMrr } = await import("@/lib/monetization-report");
    const result = await getMrr();
    expect(result).toBe(42.5);
  });
});

describe("getStrandedSubscribers", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns stranded members with paid time but no active subscription", async () => {
    membersFindMany.mockResolvedValue([
      { id: 10, plan_id: 3, plan_expiry: new Date("2027-06-01") },
      { id: 20, plan_id: 2, plan_expiry: new Date("2027-06-01") },
    ]);
    memberPlanFindMany.mockResolvedValue([
      { member_id: 20, payment_id: 2, paypal_agreement_id: "AGR-1" },
    ]);
    plansFindMany.mockResolvedValue([
      { id: 3, name: "Premium Unlimited", price: 1999, unit: "year", days: 365 },
      { id: 2, name: "Brand, monthly", price: 9, unit: "month", days: 30 },
    ]);

    const { getStrandedSubscribers } = await import("@/lib/monetization-report");
    const result = await getStrandedSubscribers();

    expect(result.stranded).toHaveLength(1);
    expect(result.stranded[0].memberId).toBe(10);
    expect(result.stranded[0].planName).toBe("Premium Unlimited");
    expect(result.stranded[0].monthlyValue).toBeCloseTo(1999 / 12);
  });

  it("flags active subscription pointing at missing plan", async () => {
    membersFindMany.mockResolvedValue([
      { id: 10, plan_id: 98, plan_expiry: new Date("2027-06-01") },
    ]);
    memberPlanFindMany.mockResolvedValue([
      { member_id: 10, payment_id: 98, paypal_agreement_id: "AGR-X" },
    ]);
    plansFindMany.mockResolvedValue([]);

    const { getStrandedSubscribers } = await import("@/lib/monetization-report");
    const result = await getStrandedSubscribers();

    expect(result.missingPlanRefs).toHaveLength(1);
    expect(result.missingPlanRefs[0].referencedPlanId).toBe(98);
  });
});

describe("getPaypalCrossCheck", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it("returns unavailable when PAYPAL_MODE is sandbox", async () => {
    process.env = { ...originalEnv, PAYPAL_MODE: "sandbox" };
    const { getPaypalCrossCheck } = await import("@/lib/monetization-report");
    const result = await getPaypalCrossCheck();
    expect(result.available).toBe(false);
    if (!result.available) {
      expect(result.reason).toContain("sandbox");
    }
  });

  it("returns unavailable when PAYPAL_MODE is unset", async () => {
    process.env = { ...originalEnv };
    delete process.env.PAYPAL_MODE;
    const { getPaypalCrossCheck } = await import("@/lib/monetization-report");
    const result = await getPaypalCrossCheck();
    expect(result.available).toBe(false);
  });

  it("includes url_plan agreements and de-dupes by agreement id (url_plan wins)", async () => {
    process.env = { ...originalEnv, PAYPAL_MODE: "live" };

    // url_plan active rows (VNOC-excluded)
    queryRawUnsafe
      .mockResolvedValueOnce([
        { paypal_agreement_id: "AGR-URL-1", payment_id: 2, member_id: 10 },
        { paypal_agreement_id: "AGR-SHARED", payment_id: 2, member_id: 20 },
      ])
      // member_plan active rows
      .mockResolvedValueOnce([
        { paypal_agreement_id: "AGR-MP-1", payment_id: 3, member_id: 30 },
        { paypal_agreement_id: "AGR-SHARED", payment_id: 2, member_id: 20 }, // duplicate
      ]);

    plansFindMany.mockResolvedValue([
      { id: 2, price: 9, unit: "month", days: 30 },
      { id: 3, price: 1999, unit: "year", days: 365 },
    ]);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input) => {
        const url = typeof input === "string" ? input : (input as Request).url;
        if (url.includes("/v1/billing/subscriptions/")) {
          return new Response(JSON.stringify({ status: "ACTIVE" }), { status: 200 });
        }
        return new Response("Not found", { status: 404 });
      },
    );

    const { getPaypalCrossCheck } = await import("@/lib/monetization-report");
    const result = await getPaypalCrossCheck();

    expect(result.available).toBe(true);
    if (result.available) {
      // AGR-URL-1 (url_plan), AGR-SHARED (url_plan wins), AGR-MP-1 (member_plan) = 3 total
      expect(result.activeCount).toBe(3);
      expect(result.fromUrlPlan.count).toBe(2); // AGR-URL-1 + AGR-SHARED
      expect(result.fromMemberPlan.count).toBe(1); // AGR-MP-1 only
    }

    // Verify only 3 PayPal GETs, not 4 (AGR-SHARED de-duped)
    const paypalCalls = fetchSpy.mock.calls.filter(
      (c) => typeof c[0] === "string" && c[0].includes("/v1/billing/subscriptions/"),
    );
    expect(paypalCalls).toHaveLength(3);

    fetchSpy.mockRestore();
  });
});

describe("getCheckoutHealth", () => {
  afterEach(() => vi.restoreAllMocks());

  it("groups checkout attempts by status correctly", async () => {
    plansFindMany.mockResolvedValue([
      { id: 2, name: "Brand", price: 9 },
    ]);
    queryRawUnsafe.mockResolvedValue([
      { plan_id: 2, status: "activated", cnt: BigInt(3) },
      { plan_id: 2, status: "abandoned", cnt: BigInt(5) },
      { plan_id: 2, status: "failed", cnt: BigInt(1) },
    ]);
    memberPaymentFindFirst.mockResolvedValue(null);

    const { getCheckoutHealth } = await import("@/lib/monetization-report");
    const result = await getCheckoutHealth();

    expect(result).toHaveLength(2);
    const sevenDay = result[0];
    expect(sevenDay.totals.started).toBe(9);
    expect(sevenDay.totals.activated).toBe(3);
    expect(sevenDay.totals.abandoned).toBe(5);
    expect(sevenDay.totals.failed).toBe(1);
  });
});

describe("getWebhookHealth", () => {
  afterEach(() => vi.restoreAllMocks());

  it("uses DB verification_status values: verified/rejected (not SUCCESS)", async () => {
    queryRawUnsafe
      .mockResolvedValueOnce([
        { verification_status: "verified", processing_status: "processed", cnt: BigInt(4) },
        { verification_status: "rejected", processing_status: "rejected", cnt: BigInt(5) },
      ])
      .mockResolvedValueOnce([
        { event_type: "BILLING.SUBSCRIPTION.ACTIVATED", verification_status: "verified", cnt: BigInt(4) },
        { event_type: "PAYMENT.SALE.COMPLETED", verification_status: "rejected", cnt: BigInt(3) },
      ])
      .mockResolvedValueOnce([]);

    const { getWebhookHealth } = await import("@/lib/monetization-report");
    const result = await getWebhookHealth();

    expect(result.accepted).toBe(4);
    expect(result.rejected).toBe(5);
  });

  it("surfaces rejected payment-completed with no accepted copy", async () => {
    queryRawUnsafe
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: BigInt(99),
          event_type: "PAYMENT.SALE.COMPLETED",
          resource_id: "RES-123",
          received_at: new Date("2026-11-18"),
        },
      ]);

    const { getWebhookHealth } = await import("@/lib/monetization-report");
    const result = await getWebhookHealth();

    expect(result.unacceptedPaymentCompleted).toHaveLength(1);
    expect(result.unacceptedPaymentCompleted[0].resourceId).toBe("RES-123");
  });
});

describe("getUnpaidBrandStats", () => {
  afterEach(() => vi.restoreAllMocks());

  it("counts unpaid owners and brands, with outlier exclusion", async () => {
    const rows = [
      ...Array.from({ length: 280 }, (_, i) => ({
        member_id: i + 1,
        brand_count: BigInt(1),
        signup_date: new Date("2026-10-01"),
      })),
      {
        member_id: 999,
        brand_count: BigInt(20000),
        signup_date: new Date("2026-01-01"),
      },
    ];
    queryRawUnsafe.mockResolvedValue(rows);

    const { getUnpaidBrandStats } = await import("@/lib/monetization-report");
    const result = await getUnpaidBrandStats();

    expect(result.ownerCount).toBe(281);
    expect(result.brandCount).toBe(280 + 20000);
    expect(result.outlierOwnerCount).toBe(1);
    expect(result.outlierBrandCount).toBe(20000);
    expect(result.excludingOutliers.ownerCount).toBe(280);
    expect(result.excludingOutliers.brandCount).toBe(280);
  });
});

describe("getOrphanPaymentStats", () => {
  afterEach(() => vi.restoreAllMocks());

  it("counts orphan payments: no url_id, positive amount, no matching url_plan", async () => {
    queryRawUnsafe.mockResolvedValue([
      { cnt: BigInt(57), total: 3880.0 },
    ]);

    const { getOrphanPaymentStats } = await import("@/lib/monetization-report");
    const result = await getOrphanPaymentStats();

    expect(result.count).toBe(57);
    expect(result.totalUsd).toBe(3880);
  });
});

describe("getSubscribersByPlanCounts", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns subscriber counts by plan from members table", async () => {
    membersGroupBy.mockResolvedValue([
      { plan_id: 3, _count: { _all: 2 } },
      { plan_id: 2, _count: { _all: 1 } },
    ]);
    plansFindMany.mockResolvedValue([
      { id: 3, name: "Premium Unlimited", price: 1999, unit: "year", days: 365 },
      { id: 2, name: "Brand, monthly", price: 9, unit: "month", days: 30 },
    ]);

    const { getSubscribersByPlanCounts } = await import("@/lib/monetization-report");
    const result = await getSubscribersByPlanCounts();

    expect(result).toHaveLength(2);
    const premium = result.find((p) => p.planId === 3);
    expect(premium?.count).toBe(2);
    expect(premium?.period).toBe("annual");
    expect(premium?.monthlyRevenue).toBeCloseTo((1999 / 12) * 2);
    const monthly = result.find((p) => p.planId === 2);
    expect(monthly?.period).toBe("monthly");
  });
});

describe("getSupportSummary", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns support ticket counts including open (AI) from support_tickets table", async () => {
    supportTicketsCount
      .mockResolvedValueOnce(3) // needsHuman (waiting_on_staff)
      .mockResolvedValueOnce(7) // open
      .mockResolvedValueOnce(15) // replied
      .mockResolvedValueOnce(25); // total

    const { getSupportSummary } = await import("@/lib/monetization-report");
    const result = await getSupportSummary();

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.needsHuman).toBe(3);
      expect(result.open).toBe(7);
      expect(result.replied).toBe(15);
      expect(result.total).toBe(25);
    }
  });

  it("returns unavailable on query failure", async () => {
    supportTicketsCount.mockRejectedValue(new Error("DB down"));

    const { getSupportSummary } = await import("@/lib/monetization-report");
    const result = await getSupportSummary();

    expect(result.available).toBe(false);
  });
});
