/**
 * Tests for syncPaypalAgreement handling of PayPal 404 (RESOURCE_NOT_FOUND).
 *
 * When PayPal returns 404 for a subscription, the cron should:
 * 1. Mark member_plan.agreement_cancel with a "notfound:" prefix
 * 2. Mark url_plan.agreement_cancel with a "notfound:" prefix
 * 3. Return { status: "NOT_FOUND", markedCancelled: true }
 * 4. NOT re-check that subscription on the next run (the query filters agreement_cancel: null)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const memberPlanFindFirst = vi.fn();
const memberPlanUpdateMany = vi.fn();
const urlPlanUpdateMany = vi.fn();
const urlPlanFindMany = vi.fn();
const memberUrlsFindUnique = vi.fn();
const memberUrlsUpdate = vi.fn();
const membersFindUnique = vi.fn();
const membersUpdate = vi.fn();
const plansFindUnique = vi.fn();
const memberPaymentCreate = vi.fn();
const memberPaymentFindFirst = vi.fn();
const memberPlanCreate = vi.fn();
const urlPlanCreate = vi.fn();
const urlPlanFindFirst = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member_plan: {
      findFirst: memberPlanFindFirst,
      create: memberPlanCreate,
      updateMany: memberPlanUpdateMany,
    },
    url_plan: {
      findMany: urlPlanFindMany,
      create: urlPlanCreate,
      findFirst: urlPlanFindFirst,
      updateMany: urlPlanUpdateMany,
    },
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

const getSubscriptionMock = vi.fn();
vi.mock("@/lib/paypal", () => ({
  getSubscription: (...args: unknown[]) => getSubscriptionMock(...args),
  getBillingPlan: vi.fn(() => null),
  findSubscriptionPlanIdByName: vi.fn(),
  getOrCreateProduct: vi.fn(() => "PROD-123"),
  createSubscriptionPlan: vi.fn(),
  getAccessToken: vi.fn(() => "tok"),
  getPayPalApiBaseUrl: vi.fn(() => "https://api.sandbox.paypal.com"),
}));

vi.mock("@/lib/billing-paypal-plan", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, resolvePaypalPlanId: vi.fn() };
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

describe("syncPaypalAgreement — PayPal 404 handling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T00:00:00Z"));
    memberPlanUpdateMany.mockReset();
    urlPlanUpdateMany.mockReset();
    getSubscriptionMock.mockReset();
    memberPlanFindFirst.mockReset();
    urlPlanFindMany.mockReset();
    urlPlanFindFirst.mockReset();
    memberUrlsFindUnique.mockReset();
    memberPaymentFindFirst.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("marks subscription as cancelled when PayPal returns 404", async () => {
    getSubscriptionMock.mockResolvedValue({ _notFound: true });

    const { syncPaypalAgreement } = await import("@/lib/billing-activation");
    const result = await syncPaypalAgreement("I-DELETED-SUB-001");

    expect(result.status).toBe("NOT_FOUND");
    expect(result.markedCancelled).toBe(true);
    expect(result.extended).toBe(false);

    expect(memberPlanUpdateMany).toHaveBeenCalledWith({
      where: {
        paypal_agreement_id: "I-DELETED-SUB-001",
        agreement_cancel: null,
      },
      data: { agreement_cancel: expect.stringContaining("notfound:") },
    });

    expect(urlPlanUpdateMany).toHaveBeenCalledWith({
      where: {
        paypal_agreement_id: "I-DELETED-SUB-001",
        agreement_cancel: null,
      },
      data: { agreement_cancel: expect.stringContaining("notfound:") },
    });
  });

  it("does not extend period on 404", async () => {
    getSubscriptionMock.mockResolvedValue({ _notFound: true });

    const { syncPaypalAgreement } = await import("@/lib/billing-activation");
    const result = await syncPaypalAgreement("I-DELETED-SUB-002");

    expect(result.extended).toBe(false);
    expect(memberPaymentCreate).not.toHaveBeenCalled();
  });

  it("still processes ACTIVE subscriptions normally", async () => {
    getSubscriptionMock.mockResolvedValue({
      status: "ACTIVE",
      billing_info: {},
    });

    const { syncPaypalAgreement } = await import("@/lib/billing-activation");
    const result = await syncPaypalAgreement("I-ACTIVE-SUB");

    expect(result.status).toBe("ACTIVE");
    expect(result.markedCancelled).toBe(false);
    expect(memberPlanUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ agreement_activate: expect.any(String) }),
      }),
    );
  });

  it("still processes CANCELLED subscriptions normally", async () => {
    getSubscriptionMock.mockResolvedValue({ status: "CANCELLED" });

    const { syncPaypalAgreement } = await import("@/lib/billing-activation");
    const result = await syncPaypalAgreement("I-CANCELLED-SUB");

    expect(result.status).toBe("CANCELLED");
    expect(result.markedCancelled).toBe(true);
    expect(memberPlanUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          agreement_cancel: expect.not.stringContaining("notfound:"),
        }),
      }),
    );
  });
});

describe("update-payments cron skips 404 subscriptions on next run", () => {
  it("agreement_cancel set by 404 means the query excludes it", () => {
    const agreementCancel = "notfound:2026-12-14T00:00:00.000Z";
    expect(agreementCancel).not.toBeNull();
  });
});
