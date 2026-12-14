/**
 * Tests for the in-memory PayPal billing-plan liveness cache.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const getBillingPlanMock = vi.fn();
vi.mock("@/lib/paypal", () => ({
  getBillingPlan: (...args: unknown[]) => getBillingPlanMock(...args),
}));

describe("isPaypalPlanLive", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T00:00:00Z"));
    getBillingPlanMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.resetModules();
  });

  it("returns true when PayPal returns a plan", async () => {
    getBillingPlanMock.mockResolvedValue({ id: "P-LIVE", status: "ACTIVE" });
    const { isPaypalPlanLive, _clearPlanCache } = await import("@/lib/billing-plan-cache");
    _clearPlanCache();
    expect(await isPaypalPlanLive("P-LIVE")).toBe(true);
    expect(getBillingPlanMock).toHaveBeenCalledTimes(1);
  });

  it("returns false when PayPal returns null (404)", async () => {
    getBillingPlanMock.mockResolvedValue(null);
    const { isPaypalPlanLive, _clearPlanCache } = await import("@/lib/billing-plan-cache");
    _clearPlanCache();
    expect(await isPaypalPlanLive("P-DEAD")).toBe(false);
    expect(getBillingPlanMock).toHaveBeenCalledTimes(1);
  });

  it("caches a live result for subsequent calls", async () => {
    getBillingPlanMock.mockResolvedValue({ id: "P-LIVE", status: "ACTIVE" });
    const { isPaypalPlanLive, _clearPlanCache } = await import("@/lib/billing-plan-cache");
    _clearPlanCache();
    await isPaypalPlanLive("P-CACHED");
    await isPaypalPlanLive("P-CACHED");
    await isPaypalPlanLive("P-CACHED");
    expect(getBillingPlanMock).toHaveBeenCalledTimes(1);
  });

  it("re-checks after TTL expires", async () => {
    getBillingPlanMock.mockResolvedValue({ id: "P-LIVE", status: "ACTIVE" });
    const { isPaypalPlanLive, _clearPlanCache } = await import("@/lib/billing-plan-cache");
    _clearPlanCache();
    await isPaypalPlanLive("P-TTL");
    expect(getBillingPlanMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(6 * 60 * 1000);
    await isPaypalPlanLive("P-TTL");
    expect(getBillingPlanMock).toHaveBeenCalledTimes(2);
  });

  it("returns true (optimistic) on transient errors with no cache", async () => {
    getBillingPlanMock.mockRejectedValue(new Error("network timeout"));
    const { isPaypalPlanLive, _clearPlanCache } = await import("@/lib/billing-plan-cache");
    _clearPlanCache();
    expect(await isPaypalPlanLive("P-OUTAGE")).toBe(true);
  });

  it("returns cached state on transient errors when cache exists", async () => {
    getBillingPlanMock.mockResolvedValue(null);
    const { isPaypalPlanLive, _clearPlanCache } = await import("@/lib/billing-plan-cache");
    _clearPlanCache();
    expect(await isPaypalPlanLive("P-WAS-DEAD")).toBe(false);

    vi.advanceTimersByTime(2 * 60 * 1000);
    getBillingPlanMock.mockRejectedValue(new Error("5xx"));
    expect(await isPaypalPlanLive("P-WAS-DEAD")).toBe(false);
  });
});
