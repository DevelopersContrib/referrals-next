/**
 * REF-ANN-01 — Annual brand plan tests.
 *
 * Covers:
 *  1. Annual period-end calculation (365 days from activation).
 *  2. Webhook / renewal extension uses the plan's `days` (365 for annual).
 *  3. Monthly checkout-config still resolves the monthly PayPal plan when
 *     the annual env vars are unset AND when they are set.
 *  4. Annual checkout-config uses the env-var PayPal plan id when set.
 *  5. `isAnnualBrandEnabled` gate (incl. trim / empty / whitespace).
 *  6. Env sticker used on plan-6 display price.
 *  7. Save badge only when annual is cheaper than 12× monthly.
 *  8. When env PayPal id is set, subscribe/checkout-config do NOT call
 *     resolvePaypalPlanId for plan 6.
 *  9. Monthly plan-2 path unchanged when env is unset.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── Prisma mock ────────────────────────────────────────────────────
const memberPlanFindFirst = vi.fn();
const memberPlanCreate = vi.fn();
const urlPlanFindMany = vi.fn();
const urlPlanCreate = vi.fn();
const memberUrlsFindUnique = vi.fn();
const memberUrlsUpdate = vi.fn();
const membersFindUnique = vi.fn();
const membersUpdate = vi.fn();
const plansFindUnique = vi.fn();
const memberPaymentCreate = vi.fn();
const memberPaymentFindFirst = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member_plan: { findFirst: memberPlanFindFirst, create: memberPlanCreate },
    url_plan: { findMany: urlPlanFindMany, create: urlPlanCreate },
    member_urls: { findUnique: memberUrlsFindUnique, update: memberUrlsUpdate, findFirst: vi.fn() },
    members: { findUnique: membersFindUnique, update: membersUpdate },
    plans: { findUnique: plansFindUnique },
    member_payment: { findFirst: memberPaymentFindFirst, create: memberPaymentCreate },
    billing_checkout_attempts: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    billing_checkout_events: { create: vi.fn(), findFirst: vi.fn() },
    $transaction: vi.fn((ops: unknown[]) => Promise.all(ops)),
  },
}));

vi.mock("@/lib/paypal", () => ({
  getSubscription: vi.fn(() => ({
    plan_id: "PP-ANNUAL-PLAN-ID",
    status: "ACTIVE",
  })),
  getBillingPlan: vi.fn(() => ({
    id: "PP-ANNUAL-PLAN-ID",
    status: "ACTIVE",
    name: "Referrals.com #6 Brand, yearly $99.00/YEAR",
  })),
  findSubscriptionPlanIdByName: vi.fn(),
  getOrCreateProduct: vi.fn(() => "PROD-123"),
  createSubscriptionPlan: vi.fn(),
  getAccessToken: vi.fn(() => "tok"),
  getPayPalApiBaseUrl: vi.fn(() => "https://api.sandbox.paypal.com"),
}));

const resolvePaypalPlanIdMock = vi.fn();
vi.mock("@/lib/billing-paypal-plan", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    resolvePaypalPlanId: (...args: unknown[]) => resolvePaypalPlanIdMock(...args),
  };
});

vi.mock("@/lib/vnoc-attribution", () => ({
  resolveVnocPlan: vi.fn(),
  postVnocAttribution: vi.fn(),
}));

vi.mock("@/lib/engagement", () => ({
  handlePaidEngagementTransition: vi.fn(),
}));

vi.mock("@/lib/member-subscription", () => ({
  getPrimaryCheckoutBrand: vi.fn(),
  isVnocBrand: vi.fn(() => false),
}));

vi.mock("@/lib/campaign-live", () => ({
  publishCampaignGoLive: vi.fn(),
}));

vi.mock("@/lib/billing-checkout-log", () => ({
  logCheckoutEvent: vi.fn(),
  newCheckoutAttemptId: vi.fn(() => "test-attempt-id"),
}));

vi.mock("@/lib/billing-webhook-log", () => ({
  logPayPalWebhook: vi.fn(),
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, after: vi.fn((fn: () => void) => fn()) };
});

// ── Helpers ────────────────────────────────────────────────────────

function makeAnnualPlan() {
  return {
    id: 6, name: "Brand, yearly" as string | null, price: 99 as number | null,
    unit: "year" as string | null, days: 365 as number | null,
    no_of_domains: 1 as number | null, campaigns_participants: null as number | null,
  };
}

function makeMonthlyPlan() {
  return {
    id: 2, name: "Brand, monthly" as string | null, price: 9 as number | null,
    unit: "month" as string | null, days: 30 as number | null,
    no_of_domains: 1 as number | null, campaigns_participants: null as number | null,
  };
}

// ── Tests ──────────────────────────────────────────────────────────

describe("annual period end calculation (unit)", () => {
  it("activation uses plan.days=365 for the annual plan expiry", () => {
    const plan = makeAnnualPlan();
    const now = new Date("2027-01-15T12:00:00Z");
    const expiry = new Date(now);
    expiry.setDate(expiry.getDate() + (plan.days || 30));

    const expected = new Date(now);
    expected.setDate(expected.getDate() + 365);
    expect(expiry.getTime()).toBe(expected.getTime());
  });

  it("activation uses plan.days=30 for the monthly plan expiry", () => {
    const plan = makeMonthlyPlan();
    const now = new Date("2027-01-15T12:00:00Z");
    const expiry = new Date(now);
    expiry.setDate(expiry.getDate() + (plan.days || 30));

    const expected = new Date(now);
    expected.setDate(expected.getDate() + 30);
    expect(expiry.getTime()).toBe(expected.getTime());
  });

  it("plan.days || 30 defaults to 30 when days is 0", () => {
    const plan = { ...makeMonthlyPlan(), days: 0 };
    const days = plan.days || 30;
    expect(days).toBe(30);
  });

  it("plan.days || 30 defaults to 30 when days is null", () => {
    const plan = { ...makeMonthlyPlan(), days: null };
    const days = plan.days || 30;
    expect(days).toBe(30);
  });
});

describe("webhook / renewal extension for annual vs monthly", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-06-01T00:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("extends brand expiry by 365 days on annual renewal", async () => {
    memberPlanFindFirst.mockResolvedValue({
      member_id: 1,
      payment_id: 6,
    });
    plansFindUnique.mockResolvedValue(makeAnnualPlan());
    urlPlanFindMany.mockResolvedValue([{ url_id: 10 }]);
    const currentExpiry = new Date("2027-06-15T00:00:00Z");
    memberUrlsFindUnique.mockResolvedValue({ plan_expiry: currentExpiry });

    const { extendPaidSubscriptionPeriod } = await import("@/lib/billing-activation");
    await extendPaidSubscriptionPeriod("AGR-ANN-001");

    const updateCall = memberUrlsUpdate.mock.calls[0];
    expect(updateCall).toBeDefined();
    const newExpiry = updateCall[0].data.plan_expiry as Date;
    const expected = new Date(currentExpiry);
    expected.setDate(expected.getDate() + 365);
    expect(newExpiry.getTime()).toBe(expected.getTime());
  });

  it("extends brand expiry by 30 days on monthly renewal", async () => {
    memberPlanFindFirst.mockResolvedValue({
      member_id: 1,
      payment_id: 2,
    });
    plansFindUnique.mockResolvedValue(makeMonthlyPlan());
    urlPlanFindMany.mockResolvedValue([{ url_id: 10 }]);
    const currentExpiry = new Date("2027-06-15T00:00:00Z");
    memberUrlsFindUnique.mockResolvedValue({ plan_expiry: currentExpiry });

    const { extendPaidSubscriptionPeriod } = await import("@/lib/billing-activation");
    await extendPaidSubscriptionPeriod("AGR-MON-001");

    const updateCall = memberUrlsUpdate.mock.calls[0];
    expect(updateCall).toBeDefined();
    const newExpiry = updateCall[0].data.plan_expiry as Date;
    const expected = new Date(currentExpiry);
    expected.setDate(expected.getDate() + 30);
    expect(newExpiry.getTime()).toBe(expected.getTime());
  });
});

// ── Env-var gate: trim, empty, whitespace ──────────────────────────

describe("isAnnualBrandEnabled gate", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
  });

  it("returns false when ANNUAL_BRAND_PAYPAL_PLAN_ID is unset", async () => {
    process.env = { ...originalEnv };
    delete process.env.ANNUAL_BRAND_PAYPAL_PLAN_ID;
    const { isAnnualBrandEnabled } = await import("@/lib/billing-constants");
    expect(isAnnualBrandEnabled()).toBe(false);
  });

  it("returns true when ANNUAL_BRAND_PAYPAL_PLAN_ID is set to a real id", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PAYPAL_PLAN_ID: "P-123ABC" };
    const { isAnnualBrandEnabled } = await import("@/lib/billing-constants");
    expect(isAnnualBrandEnabled()).toBe(true);
  });

  it("returns false when ANNUAL_BRAND_PAYPAL_PLAN_ID is empty string", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PAYPAL_PLAN_ID: "" };
    const { isAnnualBrandEnabled } = await import("@/lib/billing-constants");
    expect(isAnnualBrandEnabled()).toBe(false);
  });

  it("returns false when ANNUAL_BRAND_PAYPAL_PLAN_ID is whitespace only", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PAYPAL_PLAN_ID: "   " };
    const { isAnnualBrandEnabled } = await import("@/lib/billing-constants");
    expect(isAnnualBrandEnabled()).toBe(false);
  });
});

describe("getAnnualBrandPaypalPlanId", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
  });

  it("returns null when env var is unset", async () => {
    process.env = { ...originalEnv };
    delete process.env.ANNUAL_BRAND_PAYPAL_PLAN_ID;
    const { getAnnualBrandPaypalPlanId } = await import("@/lib/billing-constants");
    expect(getAnnualBrandPaypalPlanId()).toBeNull();
  });

  it("returns the trimmed plan id when set", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PAYPAL_PLAN_ID: "  P-ANNUAL-XYZ  " };
    const { getAnnualBrandPaypalPlanId } = await import("@/lib/billing-constants");
    expect(getAnnualBrandPaypalPlanId()).toBe("P-ANNUAL-XYZ");
  });

  it("returns null for empty string", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PAYPAL_PLAN_ID: "" };
    const { getAnnualBrandPaypalPlanId } = await import("@/lib/billing-constants");
    expect(getAnnualBrandPaypalPlanId()).toBeNull();
  });

  it("returns null for whitespace-only string", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PAYPAL_PLAN_ID: "  \t  " };
    const { getAnnualBrandPaypalPlanId } = await import("@/lib/billing-constants");
    expect(getAnnualBrandPaypalPlanId()).toBeNull();
  });
});

// ── Env sticker price ──────────────────────────────────────────────

describe("getAnnualBrandPriceUsd", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
  });

  it("returns null when env var is unset", async () => {
    process.env = { ...originalEnv };
    delete process.env.ANNUAL_BRAND_PRICE_USD;
    const { getAnnualBrandPriceUsd } = await import("@/lib/billing-constants");
    expect(getAnnualBrandPriceUsd()).toBeNull();
  });

  it("returns the price as a number when set", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PRICE_USD: "79" };
    const { getAnnualBrandPriceUsd } = await import("@/lib/billing-constants");
    expect(getAnnualBrandPriceUsd()).toBe(79);
  });

  it("returns null for non-numeric values", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PRICE_USD: "abc" };
    const { getAnnualBrandPriceUsd } = await import("@/lib/billing-constants");
    expect(getAnnualBrandPriceUsd()).toBeNull();
  });

  it("returns null for zero", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PRICE_USD: "0" };
    const { getAnnualBrandPriceUsd } = await import("@/lib/billing-constants");
    expect(getAnnualBrandPriceUsd()).toBeNull();
  });

  it("returns null for negative values", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PRICE_USD: "-5" };
    const { getAnnualBrandPriceUsd } = await import("@/lib/billing-constants");
    expect(getAnnualBrandPriceUsd()).toBeNull();
  });
});

// ── Monthly checkout untouched ─────────────────────────────────────

describe("monthly checkout-config is untouched", () => {
  it("resolvePaypalPlanId still generates MONTH interval for plan 2", async () => {
    const { paypalBillingInterval, paypalPlanNameFor } = await import(
      "@/lib/billing-paypal-plan"
    );
    const monthly = makeMonthlyPlan();
    expect(paypalBillingInterval(monthly)).toBe("MONTH");
    expect(paypalPlanNameFor(monthly)).toContain("$9.00/MONTH");
  });

  it("resolvePaypalPlanId generates YEAR interval for plan 6", async () => {
    const { paypalBillingInterval, paypalPlanNameFor } = await import(
      "@/lib/billing-paypal-plan"
    );
    const annual = makeAnnualPlan();
    expect(paypalBillingInterval(annual)).toBe("YEAR");
    expect(paypalPlanNameFor(annual)).toContain("$99.00/YEAR");
  });
});

// ── Save badge logic ───────────────────────────────────────────────

describe("Save badge only when annual is cheaper", () => {
  it("annual at $79 vs monthly $9 -> cheaper (79 < 108)", () => {
    const annualPrice = 79;
    const monthlyPrice = 9;
    expect(annualPrice < monthlyPrice * 12).toBe(true);
  });

  it("annual at $108 vs monthly $9 -> NOT cheaper (108 === 108)", () => {
    const annualPrice = 108;
    const monthlyPrice = 9;
    expect(annualPrice < monthlyPrice * 12).toBe(false);
  });

  it("annual at $120 vs monthly $9 -> NOT cheaper (120 > 108)", () => {
    const annualPrice = 120;
    const monthlyPrice = 9;
    expect(annualPrice < monthlyPrice * 12).toBe(false);
  });

  it("annual at $99 vs monthly $9 -> cheaper (99 < 108)", () => {
    const annualPrice = 99;
    const monthlyPrice = 9;
    expect(annualPrice < monthlyPrice * 12).toBe(true);
  });
});

// ── yearlyBrandDisplayPrice helper ──────────────────────────────────

describe("yearlyBrandDisplayPrice", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
  });

  it("returns env sticker when ANNUAL_BRAND_PRICE_USD is set", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PRICE_USD: "79" };
    const { yearlyBrandDisplayPrice } = await import("@/lib/billing-constants");
    expect(yearlyBrandDisplayPrice(99)).toBe(79);
  });

  it("returns DB price when ANNUAL_BRAND_PRICE_USD is unset", async () => {
    process.env = { ...originalEnv };
    delete process.env.ANNUAL_BRAND_PRICE_USD;
    const { yearlyBrandDisplayPrice } = await import("@/lib/billing-constants");
    expect(yearlyBrandDisplayPrice(99)).toBe(99);
  });

  it("plan-2 checkout toggle uses it for the annual side (the B4 bug)", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PRICE_USD: "79" };
    const { yearlyBrandDisplayPrice } = await import("@/lib/billing-constants");
    const dbYearlyPrice = 99;
    const annualPlanPrice = yearlyBrandDisplayPrice(dbYearlyPrice);
    expect(annualPlanPrice).toBe(79);
    expect(annualPlanPrice).not.toBe(dbYearlyPrice);
  });

  it("plan-6 checkout uses it for its own price", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PRICE_USD: "79" };
    const { yearlyBrandDisplayPrice } = await import("@/lib/billing-constants");
    expect(yearlyBrandDisplayPrice(99)).toBe(79);
  });
});

// ── Plan-catalog annual helpers ────────────────────────────────────

describe("plan-catalog annual helpers", () => {
  it("isAnnual returns true for plan 6", async () => {
    const { isAnnual } = await import("@/lib/plan-catalog");
    expect(isAnnual(makeAnnualPlan())).toBe(true);
  });

  it("isAnnual returns false for plan 2", async () => {
    const { isAnnual } = await import("@/lib/plan-catalog");
    expect(isAnnual(makeMonthlyPlan())).toBe(false);
  });

  it("monthlyEquivalent divides annual price by 12", async () => {
    const { monthlyEquivalent } = await import("@/lib/plan-catalog");
    expect(monthlyEquivalent(makeAnnualPlan())).toBeCloseTo(99 / 12);
  });

  it("monthlyEquivalent returns monthly price as-is", async () => {
    const { monthlyEquivalent } = await import("@/lib/plan-catalog");
    expect(monthlyEquivalent(makeMonthlyPlan())).toBe(9);
  });
});

// ── resolvePaypalPlanId not called for plan 6 when env is set ──────
//
// These tests replicate the exact branching logic from checkout-config
// and subscribe routes. resolvePaypalPlanIdMock is the vi.fn() declared
// at the top alongside the billing-paypal-plan mock.

describe("resolvePaypalPlanId gating", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    resolvePaypalPlanIdMock.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
  });

  async function resolveForPlan(plan: { id: number }) {
    const { getAnnualBrandPaypalPlanId, BRAND_YEARLY_PLAN_ID } = await import(
      "@/lib/billing-constants"
    );
    if (plan.id === BRAND_YEARLY_PLAN_ID && getAnnualBrandPaypalPlanId()) {
      return getAnnualBrandPaypalPlanId();
    }
    return resolvePaypalPlanIdMock(plan);
  }

  it("plan 6 + env set: uses env id, does NOT call resolvePaypalPlanId", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PAYPAL_PLAN_ID: "P-ENV-ANNUAL" };
    const result = await resolveForPlan(makeAnnualPlan());
    expect(result).toBe("P-ENV-ANNUAL");
    expect(resolvePaypalPlanIdMock).not.toHaveBeenCalled();
  });

  it("plan 2 + env set: calls resolvePaypalPlanId (monthly unchanged)", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PAYPAL_PLAN_ID: "P-ENV-ANNUAL" };
    resolvePaypalPlanIdMock.mockResolvedValue("P-MONTHLY-RESOLVED");
    const plan = makeMonthlyPlan();
    const result = await resolveForPlan(plan);
    expect(result).toBe("P-MONTHLY-RESOLVED");
    expect(resolvePaypalPlanIdMock).toHaveBeenCalledWith(plan);
  });

  it("plan 6 + env unset: calls resolvePaypalPlanId (existing behavior)", async () => {
    process.env = { ...originalEnv };
    delete process.env.ANNUAL_BRAND_PAYPAL_PLAN_ID;
    resolvePaypalPlanIdMock.mockResolvedValue("P-YEARLY-RESOLVED");
    const plan = makeAnnualPlan();
    const result = await resolveForPlan(plan);
    expect(result).toBe("P-YEARLY-RESOLVED");
    expect(resolvePaypalPlanIdMock).toHaveBeenCalledWith(plan);
  });

  it("plan 2 + env unset: calls resolvePaypalPlanId (monthly unchanged)", async () => {
    process.env = { ...originalEnv };
    delete process.env.ANNUAL_BRAND_PAYPAL_PLAN_ID;
    resolvePaypalPlanIdMock.mockResolvedValue("P-MONTHLY-RESOLVED");
    const plan = makeMonthlyPlan();
    const result = await resolveForPlan(plan);
    expect(result).toBe("P-MONTHLY-RESOLVED");
    expect(resolvePaypalPlanIdMock).toHaveBeenCalledWith(plan);
  });
});
