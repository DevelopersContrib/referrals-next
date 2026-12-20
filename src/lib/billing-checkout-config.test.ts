import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  BRAND_MONTHLY_PLAN_ID,
  BRAND_YEARLY_PLAN_ID,
} from "@/lib/billing-constants";

const getBillingPlanMock = vi.fn();
const logCheckoutEventMock = vi.fn();

vi.mock("@/lib/paypal", () => ({
  getBillingPlan: (...args: unknown[]) => getBillingPlanMock(...args),
}));

vi.mock("@/lib/billing-checkout-log", () => ({
  logCheckoutEvent: (...args: unknown[]) => logCheckoutEventMock(...args),
}));

describe("guardEnvGatedPaypalPlan", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    getBillingPlanMock.mockReset();
    logCheckoutEventMock.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("returns 503 and logs server_error when annual env-gated plan 404s", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PAYPAL_PLAN_ID: "P-DEAD-ANNUAL" };
    getBillingPlanMock.mockResolvedValue(null);

    const { _clearPlanCache } = await import("@/lib/billing-plan-cache");
    const { guardEnvGatedPaypalPlan, isEnvGatedPaypalPlan } = await import(
      "@/lib/billing-plan-guard"
    );
    _clearPlanCache();

    expect(isEnvGatedPaypalPlan(BRAND_YEARLY_PLAN_ID, "P-DEAD-ANNUAL")).toBe(true);

    const res = await guardEnvGatedPaypalPlan({
      attemptId: "att-1",
      memberId: 42,
      planId: BRAND_YEARLY_PLAN_ID,
      brandId: 7,
      paypalPlanId: "P-DEAD-ANNUAL",
      checkoutMode: "in_page",
    });

    expect(res).not.toBeNull();
    expect(res!.status).toBe(503);
    expect(await res!.json()).toEqual({
      error:
        "This plan is temporarily unavailable. Please choose another plan or try again later.",
      code: "PAYPAL_PLAN_NOT_FOUND",
    });
    expect(logCheckoutEventMock).toHaveBeenCalledWith({
      attemptId: "att-1",
      memberId: 42,
      planId: BRAND_YEARLY_PLAN_ID,
      brandId: 7,
      eventName: "server_error",
      checkoutMode: "in_page",
      errorCode: "PAYPAL_PLAN_NOT_FOUND",
      errorMessage: "Configured PayPal plan is no longer available",
    });
  });

  it("returns 503 and logs server_error when intro env-gated plan 404s", async () => {
    process.env = { ...originalEnv, BRAND_INTRO_PAYPAL_PLAN_ID: "P-DEAD-INTRO" };
    getBillingPlanMock.mockResolvedValue(null);

    const { _clearPlanCache } = await import("@/lib/billing-plan-cache");
    const { guardEnvGatedPaypalPlan, isEnvGatedPaypalPlan } = await import(
      "@/lib/billing-plan-guard"
    );
    _clearPlanCache();

    expect(isEnvGatedPaypalPlan(BRAND_MONTHLY_PLAN_ID, "P-DEAD-INTRO")).toBe(true);

    const res = await guardEnvGatedPaypalPlan({
      attemptId: "att-2",
      memberId: 42,
      planId: BRAND_MONTHLY_PLAN_ID,
      brandId: 7,
      paypalPlanId: "P-DEAD-INTRO",
      checkoutMode: "redirect",
    });

    expect(res).not.toBeNull();
    expect(res!.status).toBe(503);
    expect(await res!.json()).toMatchObject({ code: "PAYPAL_PLAN_NOT_FOUND" });
    expect(logCheckoutEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        attemptId: "att-2",
        checkoutMode: "redirect",
        errorCode: "PAYPAL_PLAN_NOT_FOUND",
      }),
    );
  });

  it("returns null when env-gated plan is live on PayPal", async () => {
    process.env = { ...originalEnv, ANNUAL_BRAND_PAYPAL_PLAN_ID: "P-LIVE-ANNUAL" };
    getBillingPlanMock.mockResolvedValue({
      id: "P-LIVE-ANNUAL",
      status: "ACTIVE",
      name: "Annual Plan",
    });

    const { _clearPlanCache } = await import("@/lib/billing-plan-cache");
    const { guardEnvGatedPaypalPlan } = await import("@/lib/billing-plan-guard");
    _clearPlanCache();

    const res = await guardEnvGatedPaypalPlan({
      attemptId: "att-3",
      memberId: 42,
      planId: BRAND_YEARLY_PLAN_ID,
      brandId: 7,
      paypalPlanId: "P-LIVE-ANNUAL",
      checkoutMode: "in_page",
    });

    expect(res).toBeNull();
    expect(logCheckoutEventMock).not.toHaveBeenCalled();
  });

  it("skips PayPal liveness check for non-env-gated plans", async () => {
    process.env = { ...originalEnv };
    delete process.env.ANNUAL_BRAND_PAYPAL_PLAN_ID;
    delete process.env.BRAND_INTRO_PAYPAL_PLAN_ID;

    const { guardEnvGatedPaypalPlan, isEnvGatedPaypalPlan } = await import(
      "@/lib/billing-plan-guard"
    );

    expect(isEnvGatedPaypalPlan(BRAND_MONTHLY_PLAN_ID, "P-RESOLVED-STANDARD")).toBe(
      false,
    );

    const res = await guardEnvGatedPaypalPlan({
      attemptId: "att-4",
      memberId: 42,
      planId: BRAND_MONTHLY_PLAN_ID,
      brandId: 7,
      paypalPlanId: "P-RESOLVED-STANDARD",
      checkoutMode: "redirect",
    });

    expect(res).toBeNull();
    expect(getBillingPlanMock).not.toHaveBeenCalled();
    expect(logCheckoutEventMock).not.toHaveBeenCalled();
  });
});
