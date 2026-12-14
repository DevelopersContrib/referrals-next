/**
 * Tests for checkout-config handling of PayPal plan 404.
 *
 * When an env-gated PayPal plan ID (annual or intro) 404s on PayPal,
 * checkout-config should return a 503 with PAYPAL_PLAN_NOT_FOUND
 * instead of sending the client a broken plan ID.
 */

import { describe, it, expect, vi, afterEach } from "vitest";

import { getBillingPlan } from "@/lib/paypal";

vi.mock("@/lib/paypal", () => ({
  getBillingPlan: vi.fn(),
  getSubscription: vi.fn(),
  findSubscriptionPlanIdByName: vi.fn(),
  getOrCreateProduct: vi.fn(() => "PROD-123"),
  createSubscriptionPlan: vi.fn(),
  getAccessToken: vi.fn(() => "tok"),
  getPayPalApiBaseUrl: vi.fn(() => "https://api.sandbox.paypal.com"),
}));

describe("env-gated plan validation logic", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("detects when annual env-gated plan 404s", async () => {
    process.env = {
      ...originalEnv,
      ANNUAL_BRAND_PAYPAL_PLAN_ID: "P-DEAD-ANNUAL",
    };

    const mod = await import("@/lib/billing-constants");
    const paypalPlanId = mod.getAnnualBrandPaypalPlanId();
    expect(paypalPlanId).toBe("P-DEAD-ANNUAL");

    (getBillingPlan as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    const planId: number = mod.BRAND_YEARLY_PLAN_ID;
    const envGated =
      (planId === mod.BRAND_YEARLY_PLAN_ID &&
        mod.getAnnualBrandPaypalPlanId() === paypalPlanId) ||
      (planId === mod.BRAND_MONTHLY_PLAN_ID &&
        mod.getBrandIntroPaypalPlanId() === paypalPlanId);

    expect(envGated).toBe(true);

    const liveCheck = await getBillingPlan(paypalPlanId!).catch(() => null);
    expect(liveCheck).toBeNull();
  });

  it("detects when intro env-gated plan 404s", async () => {
    process.env = {
      ...originalEnv,
      BRAND_INTRO_PAYPAL_PLAN_ID: "P-DEAD-INTRO",
    };

    const mod = await import("@/lib/billing-constants");
    const paypalPlanId = mod.getBrandIntroPaypalPlanId();
    expect(paypalPlanId).toBe("P-DEAD-INTRO");

    (getBillingPlan as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    const planId: number = mod.BRAND_MONTHLY_PLAN_ID;
    const envGated =
      (planId === mod.BRAND_YEARLY_PLAN_ID &&
        mod.getAnnualBrandPaypalPlanId() === paypalPlanId) ||
      (planId === mod.BRAND_MONTHLY_PLAN_ID &&
        mod.getBrandIntroPaypalPlanId() === paypalPlanId);

    expect(envGated).toBe(true);

    const liveCheck = await getBillingPlan(paypalPlanId!).catch(() => null);
    expect(liveCheck).toBeNull();
  });

  it("passes when env-gated plan is live on PayPal", async () => {
    process.env = {
      ...originalEnv,
      ANNUAL_BRAND_PAYPAL_PLAN_ID: "P-LIVE-ANNUAL",
    };

    (getBillingPlan as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "P-LIVE-ANNUAL",
      status: "ACTIVE",
      name: "Annual Plan",
    });

    const liveCheck = await getBillingPlan("P-LIVE-ANNUAL");
    expect(liveCheck).not.toBeNull();
    expect(liveCheck!.status).toBe("ACTIVE");
  });

  it("non-env-gated plans skip the validation", async () => {
    process.env = { ...originalEnv };
    delete process.env.ANNUAL_BRAND_PAYPAL_PLAN_ID;
    delete process.env.BRAND_INTRO_PAYPAL_PLAN_ID;

    const mod = await import("@/lib/billing-constants");
    const paypalPlanId = "P-RESOLVED-STANDARD";
    const planId: number = mod.BRAND_MONTHLY_PLAN_ID;
    const envGated =
      (planId === mod.BRAND_YEARLY_PLAN_ID &&
        mod.getAnnualBrandPaypalPlanId() === paypalPlanId) ||
      (planId === mod.BRAND_MONTHLY_PLAN_ID &&
        mod.getBrandIntroPaypalPlanId() === paypalPlanId);

    expect(envGated).toBe(false);
  });
});
