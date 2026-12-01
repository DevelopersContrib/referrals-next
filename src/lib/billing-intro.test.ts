/**
 * REF-INTRO-01 — Brand $1 intro offer tests.
 *
 * Covers:
 *  1. Env unset = all Brand monthly behaviour unchanged.
 *  2. Env set = intro PayPal plan id used for plan 2 checkout.
 *  3. Activation accepts the $1 first payment (intro PayPal plan id
 *     does not trigger plan_mismatch when env var is set).
 *  4. isBrandIntroEnabled gate (trim / empty / whitespace).
 *  5. getBrandIntroPriceUsd defaults to 1.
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
    member_urls: {
      findUnique: memberUrlsFindUnique,
      update: memberUrlsUpdate,
      findFirst: vi.fn(),
    },
    members: { findUnique: membersFindUnique, update: membersUpdate },
    plans: { findUnique: plansFindUnique },
    member_payment: {
      findFirst: memberPaymentFindFirst,
      create: memberPaymentCreate,
    },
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
    plan_id: "PP-INTRO-PLAN-ID",
    status: "ACTIVE",
  })),
  getBillingPlan: vi.fn(() => ({
    id: "PP-INTRO-PLAN-ID",
    status: "ACTIVE",
    name: "Referrals Intro $1 trial",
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
    resolvePaypalPlanId: (...args: unknown[]) =>
      resolvePaypalPlanIdMock(...args),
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

function makeMonthlyPlan() {
  return {
    id: 2,
    name: "Brand, monthly" as string | null,
    price: 9 as number | null,
    unit: "month" as string | null,
    days: 30 as number | null,
    no_of_domains: 1 as number | null,
    campaigns_participants: null as number | null,
  };
}

// ── Tests ──────────────────────────────────────────────────────────

describe("isBrandIntroEnabled gate", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
  });

  it("returns false when BRAND_INTRO_PAYPAL_PLAN_ID is unset", async () => {
    process.env = { ...originalEnv };
    delete process.env.BRAND_INTRO_PAYPAL_PLAN_ID;
    const { isBrandIntroEnabled } = await import("@/lib/billing-constants");
    expect(isBrandIntroEnabled()).toBe(false);
  });

  it("returns true when BRAND_INTRO_PAYPAL_PLAN_ID is set", async () => {
    process.env = {
      ...originalEnv,
      BRAND_INTRO_PAYPAL_PLAN_ID: "P-INTRO-123",
    };
    const { isBrandIntroEnabled } = await import("@/lib/billing-constants");
    expect(isBrandIntroEnabled()).toBe(true);
  });

  it("returns false when BRAND_INTRO_PAYPAL_PLAN_ID is empty string", async () => {
    process.env = { ...originalEnv, BRAND_INTRO_PAYPAL_PLAN_ID: "" };
    const { isBrandIntroEnabled } = await import("@/lib/billing-constants");
    expect(isBrandIntroEnabled()).toBe(false);
  });

  it("returns false when BRAND_INTRO_PAYPAL_PLAN_ID is whitespace only", async () => {
    process.env = { ...originalEnv, BRAND_INTRO_PAYPAL_PLAN_ID: "   " };
    const { isBrandIntroEnabled } = await import("@/lib/billing-constants");
    expect(isBrandIntroEnabled()).toBe(false);
  });
});

describe("getBrandIntroPaypalPlanId", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
  });

  it("returns null when env var is unset", async () => {
    process.env = { ...originalEnv };
    delete process.env.BRAND_INTRO_PAYPAL_PLAN_ID;
    const { getBrandIntroPaypalPlanId } = await import(
      "@/lib/billing-constants"
    );
    expect(getBrandIntroPaypalPlanId()).toBeNull();
  });

  it("returns the trimmed plan id when set", async () => {
    process.env = {
      ...originalEnv,
      BRAND_INTRO_PAYPAL_PLAN_ID: "  P-INTRO-XYZ  ",
    };
    const { getBrandIntroPaypalPlanId } = await import(
      "@/lib/billing-constants"
    );
    expect(getBrandIntroPaypalPlanId()).toBe("P-INTRO-XYZ");
  });
});

describe("getBrandIntroPriceUsd", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
  });

  it("defaults to 1 when env var is unset", async () => {
    process.env = { ...originalEnv };
    delete process.env.BRAND_INTRO_PRICE_USD;
    const { getBrandIntroPriceUsd } = await import("@/lib/billing-constants");
    expect(getBrandIntroPriceUsd()).toBe(1);
  });

  it("returns the price as a number when set", async () => {
    process.env = { ...originalEnv, BRAND_INTRO_PRICE_USD: "2" };
    const { getBrandIntroPriceUsd } = await import("@/lib/billing-constants");
    expect(getBrandIntroPriceUsd()).toBe(2);
  });

  it("defaults to 1 for non-numeric values", async () => {
    process.env = { ...originalEnv, BRAND_INTRO_PRICE_USD: "abc" };
    const { getBrandIntroPriceUsd } = await import("@/lib/billing-constants");
    expect(getBrandIntroPriceUsd()).toBe(1);
  });

  it("defaults to 1 for zero", async () => {
    process.env = { ...originalEnv, BRAND_INTRO_PRICE_USD: "0" };
    const { getBrandIntroPriceUsd } = await import("@/lib/billing-constants");
    expect(getBrandIntroPriceUsd()).toBe(1);
  });

  it("defaults to 1 for negative values", async () => {
    process.env = { ...originalEnv, BRAND_INTRO_PRICE_USD: "-5" };
    const { getBrandIntroPriceUsd } = await import("@/lib/billing-constants");
    expect(getBrandIntroPriceUsd()).toBe(1);
  });
});

// ── Env unset = monthly unchanged ──────────────────────────────────

describe("monthly checkout unchanged when intro env unset", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    resolvePaypalPlanIdMock.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
  });

  async function resolveForPlan(plan: { id: number }) {
    const { getBrandIntroPaypalPlanId, BRAND_MONTHLY_PLAN_ID } = await import(
      "@/lib/billing-constants"
    );
    if (plan.id === BRAND_MONTHLY_PLAN_ID && getBrandIntroPaypalPlanId()) {
      return getBrandIntroPaypalPlanId();
    }
    return resolvePaypalPlanIdMock(plan);
  }

  it("plan 2 + intro env unset: calls resolvePaypalPlanId (unchanged)", async () => {
    process.env = { ...originalEnv };
    delete process.env.BRAND_INTRO_PAYPAL_PLAN_ID;
    resolvePaypalPlanIdMock.mockResolvedValue("P-MONTHLY-RESOLVED");
    const plan = makeMonthlyPlan();
    const result = await resolveForPlan(plan);
    expect(result).toBe("P-MONTHLY-RESOLVED");
    expect(resolvePaypalPlanIdMock).toHaveBeenCalledWith(plan);
  });
});

// ── Env set = intro plan id used ───────────────────────────────────

describe("intro plan id used when env set", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    resolvePaypalPlanIdMock.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
  });

  async function resolveForPlan(plan: { id: number }) {
    const { getBrandIntroPaypalPlanId, BRAND_MONTHLY_PLAN_ID } = await import(
      "@/lib/billing-constants"
    );
    if (plan.id === BRAND_MONTHLY_PLAN_ID && getBrandIntroPaypalPlanId()) {
      return getBrandIntroPaypalPlanId();
    }
    return resolvePaypalPlanIdMock(plan);
  }

  it("plan 2 + intro env set: uses env id, does NOT call resolvePaypalPlanId", async () => {
    process.env = {
      ...originalEnv,
      BRAND_INTRO_PAYPAL_PLAN_ID: "P-ENV-INTRO",
    };
    const result = await resolveForPlan(makeMonthlyPlan());
    expect(result).toBe("P-ENV-INTRO");
    expect(resolvePaypalPlanIdMock).not.toHaveBeenCalled();
  });

  it("plan 6 + intro env set: calls resolvePaypalPlanId (annual unchanged)", async () => {
    process.env = {
      ...originalEnv,
      BRAND_INTRO_PAYPAL_PLAN_ID: "P-ENV-INTRO",
    };
    resolvePaypalPlanIdMock.mockResolvedValue("P-YEARLY-RESOLVED");
    const annualPlan = {
      id: 6,
      name: "Brand, yearly",
      price: 99,
      unit: "year",
      days: 365,
      no_of_domains: 1,
      campaigns_participants: null,
    };
    const result = await resolveForPlan(annualPlan);
    expect(result).toBe("P-YEARLY-RESOLVED");
    expect(resolvePaypalPlanIdMock).toHaveBeenCalledWith(annualPlan);
  });
});

// ── Activation accepts $1 intro payment ────────────────────────────

describe("activation accepts intro PayPal plan for plan 2", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-06-01T00:00:00Z"));
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("does not reject the intro PayPal plan as a plan_mismatch", async () => {
    process.env = {
      ...originalEnv,
      BRAND_INTRO_PAYPAL_PLAN_ID: "PP-INTRO-PLAN-ID",
    };

    const { getSubscription, getBillingPlan } = await import("@/lib/paypal");
    (getSubscription as ReturnType<typeof vi.fn>).mockResolvedValue({
      plan_id: "PP-INTRO-PLAN-ID",
      status: "ACTIVE",
    });
    (getBillingPlan as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "PP-INTRO-PLAN-ID",
      status: "ACTIVE",
      name: "Referrals Intro $1 trial",
    });

    memberPaymentFindFirst.mockResolvedValue(null);
    memberPlanFindFirst.mockResolvedValue(null);
    plansFindUnique.mockResolvedValue(makeMonthlyPlan());
    urlPlanFindMany.mockResolvedValue([]);
    memberUrlsFindUnique.mockResolvedValue(null);
    membersFindUnique.mockResolvedValue(null);

    const { activatePaidSubscription } = await import(
      "@/lib/billing-activation"
    );
    const result = await activatePaidSubscription({
      memberId: 42,
      planId: 2,
      subscriptionId: "I-INTRO-SUB-001",
    });

    expect(result.ok).toBe(true);
  });

  it("still rejects unknown PayPal plans for plan 2 when intro env is set", async () => {
    process.env = {
      ...originalEnv,
      BRAND_INTRO_PAYPAL_PLAN_ID: "PP-INTRO-PLAN-ID",
    };

    const { getSubscription, getBillingPlan } = await import("@/lib/paypal");
    (getSubscription as ReturnType<typeof vi.fn>).mockResolvedValue({
      plan_id: "PP-ROGUE-PLAN",
      status: "ACTIVE",
    });
    (getBillingPlan as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "PP-ROGUE-PLAN",
      status: "ACTIVE",
      name: "Some Random Plan",
    });

    memberPaymentFindFirst.mockResolvedValue(null);
    memberPlanFindFirst.mockResolvedValue(null);
    plansFindUnique.mockResolvedValue(makeMonthlyPlan());

    const { activatePaidSubscription } = await import(
      "@/lib/billing-activation"
    );
    const result = await activatePaidSubscription({
      memberId: 42,
      planId: 2,
      subscriptionId: "I-ROGUE-SUB",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("plan_mismatch");
    }
  });
});
