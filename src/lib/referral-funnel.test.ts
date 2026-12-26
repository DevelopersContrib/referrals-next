/**
 * Referral funnel: click → attribution → signup → checkout → activation → payout
 *
 * Every stage is exercised with fully mocked Prisma and PayPal.
 * Zero side effects: no DB writes, no PayPal API calls.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ── Prisma mock ────────────────────────────────────────────────────
// Built as a Proxy so any prisma.model.method returns a stub by default.
function makePrismaMock() {
  const calls: { model: string; method: string; args: unknown }[] = [];
  const overrides = new Map<string, (...args: unknown[]) => unknown>();

  function setOverride(key: string, fn: (...args: unknown[]) => unknown) {
    overrides.set(key, fn);
  }

  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_target, model: string) {
      if (model === "$transaction") {
        return async (fns: (() => Promise<unknown>)[] | ((tx: unknown) => unknown)) => {
          if (typeof fns === "function") return fns(proxy);
          for (const fn of fns) await fn;
        };
      }
      if (model === "$executeRaw") return async () => 1;
      if (model === "$queryRaw") return async () => [];
      if (model === "$queryRawUnsafe") {
        return async (...args: unknown[]) => {
          calls.push({ model: "$queryRawUnsafe", method: "call", args });
          const key = "$queryRawUnsafe.call";
          if (overrides.has(key)) return overrides.get(key)!(...args);
          return [];
        };
      }
      return new Proxy(
        {},
        {
          get(_t, method: string) {
            return async (...args: unknown[]) => {
              calls.push({ model, method, args });
              const key = `${model}.${method}`;
              if (overrides.has(key)) return overrides.get(key)!(...args);
              return null;
            };
          },
        },
      );
    },
  };
  const proxy = new Proxy({} as Record<string, unknown>, handler);
  return { prisma: proxy, calls, setOverride };
}

// ── Shared mocks ───────────────────────────────────────────────────
let prismaMock: ReturnType<typeof makePrismaMock>;

beforeEach(() => {
  prismaMock = makePrismaMock();
  vi.doMock("@/lib/prisma", () => ({
    prisma: prismaMock.prisma,
    withPoolParams: (url: string) => url,
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

// ── Stage 1: Refer link / click tracking ───────────────────────────
describe("Stage 1 — refer link redirect (/go/<domain>)", () => {
  it("resolveGoDestination keeps referrals.com URLs and blocks open redirects", async () => {
    const { resolveGoDestination, safeGoDestination } = await import(
      "@/lib/go-referral"
    );
    const fakeNetwork = async () => false;
    const root = "https://www.referrals.com";

    const safe = await resolveGoDestination(
      "https://www.referrals.com/signup",
      root,
      fakeNetwork,
    );
    expect(safe.url.hostname).toBe("www.referrals.com");
    expect(safe.networkDomain).toBeNull();

    const blocked = await resolveGoDestination(
      "https://evil.example/phish",
      root,
      fakeNetwork,
    );
    expect(blocked.url.toString()).toBe(`${root}/signup`);
    expect(blocked.networkDomain).toBeNull();

    const legacy = safeGoDestination("https://evil.example/phish", root);
    expect(legacy.toString()).toBe(`${root}/signup`);
  });

  it("flags a VNOC network domain and passes it through", async () => {
    const { resolveGoDestination } = await import("@/lib/go-referral");
    const networkDomains = new Set(["handyman.com"]);
    const result = await resolveGoDestination(
      "https://handyman.com/pros",
      "https://www.referrals.com",
      async (d) => networkDomains.has(d),
    );
    expect(result.networkDomain).toBe("handyman.com");
    expect(result.url.pathname).toBe("/pros");
  });
});

// ── Stage 2: Attribution cookie ────────────────────────────────────
describe("Stage 2 — attribution cookie", () => {
  it("redirectWithReferralCookie sets a 30-day cookie with participant id", async () => {
    const { redirectWithReferralCookie, REFERRAL_COOKIE_MAX_AGE } =
      await import("@/lib/referral-attribution-cookie");

    const dest = new URL("https://www.referrals.com/signup");
    const response = redirectWithReferralCookie(
      dest,
      42,
      "https://www.referrals.com",
    );
    expect(response.status).toBe(302);
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("ref=42");
    expect(REFERRAL_COOKIE_MAX_AGE).toBe(60 * 60 * 24 * 30);
  });

  it("sets SameSite=None for cross-site hops", async () => {
    const { redirectWithReferralCookie } = await import(
      "@/lib/referral-attribution-cookie"
    );
    const dest = new URL("https://handyman.com/signup");
    const response = redirectWithReferralCookie(
      dest,
      99,
      "https://www.referrals.com",
    );
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie.toLowerCase()).toContain("samesite=none");
  });
});

// ── Stage 3: Signup referral enrollment ────────────────────────────
describe("Stage 3 — signup referral enrollment", () => {
  it("enrollMemberInSignupReferral creates participant and returns invite link", async () => {
    prismaMock.setOverride("member_campaigns.findUnique", () => ({
      id: 77,
    }));
    prismaMock.setOverride("campaign_participants.findFirst", () => null);
    prismaMock.setOverride("campaign_participants.create", () => ({
      id: 100,
      campaign_id: 77,
      email: "test@example.com",
      referral_url: null,
      participant_id: 5,
    }));
    prismaMock.setOverride("participants_share.findFirst", () => null);
    prismaMock.setOverride("participants_share.create", () => ({}));
    prismaMock.setOverride("campaign_participants.update", () => ({}));

    const { enrollMemberInSignupReferral } = await import(
      "@/lib/signup-referral"
    );
    const result = await enrollMemberInSignupReferral({
      memberId: 5,
      email: "test@example.com",
      name: "Tester",
    });
    expect(result).not.toBeNull();
    expect(result!.campaignId).toBe(77);
    expect(result!.participantId).toBe(100);
    expect(result!.created).toBe(true);
    expect(result!.shareUrl).toContain("/t/");
  });
});

// ── Stage 4: Checkout config (read-only checks) ───────────────────
describe("Stage 4 — billing checkout config", () => {
  it("billing constants expose the correct plan ids", async () => {
    const c = await import("@/lib/billing-constants");
    expect(c.DEFAULT_PAID_PLAN_ID).toBe(2);
    expect(c.BRAND_MONTHLY_PLAN_ID).toBe(2);
    expect(c.BRAND_YEARLY_PLAN_ID).toBe(6);
    expect(c.PUBLIC_SALE_PLAN_IDS).toContain(2);
    expect(c.TRIAL_DAYS).toBe(14);
  });

  it("paypalPlanNameFor is deterministic and encodes plan id + price", async () => {
    const { paypalPlanNameFor } = await import("@/lib/billing-paypal-plan");
    const plan = { id: 2, name: "Brand, monthly", price: 9, unit: "month" };
    const name = paypalPlanNameFor(plan);
    expect(name).toContain("#2");
    expect(name).toContain("$9.00");
    expect(name).toContain("MONTH");
    expect(paypalPlanNameFor(plan)).toBe(name);
  });
});

// ── Stage 5: Activation (mocked PayPal) ───────────────────────────
describe("Stage 5 — subscription activation", () => {
  it("activatePaidSubscription detects already-processed subscription", async () => {
    prismaMock.setOverride("billing_checkout_attempts.findFirst", () => ({
      attempt_id: "aaaa-bbbb",
      checkout_mode: "in_page",
    }));
    prismaMock.setOverride("billing_checkout_events.create", () => ({}));
    prismaMock.setOverride("billing_checkout_attempts.upsert", () => ({}));
    prismaMock.setOverride("plans.findUnique", () => ({
      id: 2,
      price: 9,
      days: 30,
      no_of_domains: 1,
    }));
    prismaMock.setOverride("member_payment.findFirst", () => ({
      id: 1,
      transaction_id: "I-ALREADY-DONE",
    }));

    vi.doMock("@/lib/paypal", () => ({
      getSubscription: async () => ({
        plan_id: "P-123",
        status: "ACTIVE",
      }),
      getBillingPlan: async () => ({
        name: "Referrals.com #2 Brand, monthly $9.00/MONTH",
        status: "ACTIVE",
      }),
    }));

    const { activatePaidSubscription } = await import(
      "@/lib/billing-activation"
    );
    const result = await activatePaidSubscription({
      memberId: 1,
      planId: 2,
      subscriptionId: "I-ALREADY-DONE",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.alreadyProcessed).toBe(true);
  });

  it("activatePaidSubscription rejects missing subscriptionId", async () => {
    prismaMock.setOverride("billing_checkout_attempts.findFirst", () => null);
    prismaMock.setOverride("billing_checkout_events.create", () => ({}));
    prismaMock.setOverride("billing_checkout_attempts.upsert", () => ({}));

    const { activatePaidSubscription } = await import(
      "@/lib/billing-activation"
    );
    const result = await activatePaidSubscription({
      memberId: 1,
      planId: 2,
      subscriptionId: "",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("missing_params");
  });
});

// ── Stage 6: Webhook processing ────────────────────────────────────
describe("Stage 6 — PayPal webhook log", () => {
  it("logPayPalWebhook persists delivery via upsert", async () => {
    let upsertCalled = false;
    prismaMock.setOverride(
      "billing_paypal_webhook_events.upsert",
      () => {
        upsertCalled = true;
        return {};
      },
    );

    const { logPayPalWebhook } = await import("@/lib/billing-webhook-log");
    await logPayPalWebhook({
      transmissionId: "tx-123",
      eventType: "BILLING.SUBSCRIPTION.ACTIVATED",
      resourceId: "I-SUB-123",
      verificationStatus: "verified",
      processingStatus: "processed",
    });
    expect(upsertCalled).toBe(true);
  });
});

// ── Stage 7: Reward / payout ───────────────────────────────────────
describe("Stage 7 — campaign reward / payout record", () => {
  it("referrerShouldReceiveReward returns true when signup threshold is met", async () => {
    prismaMock.setOverride("participants_rewards.findFirst", () => null);
    prismaMock.setOverride("campaign_participants.count", () => 3);

    const { referrerShouldReceiveReward } = await import(
      "@/lib/campaign-reward"
    );
    const should = await referrerShouldReceiveReward(
      { num_signups: 3, reward_type: 2 },
      10,
      42,
    );
    expect(should).toBe(true);
  });

  it("referrerShouldReceiveReward returns false when already rewarded", async () => {
    prismaMock.setOverride("participants_rewards.findFirst", () => ({
      id: 1,
    }));

    const { referrerShouldReceiveReward } = await import(
      "@/lib/campaign-reward"
    );
    const should = await referrerShouldReceiveReward(
      { num_signups: 1, reward_type: 1 },
      10,
      42,
    );
    expect(should).toBe(false);
  });

  it("processReward creates a coupon reward and marks coupon used", async () => {
    prismaMock.setOverride("campaign_coupons.findFirst", () => ({
      id: 1,
      code: "SAVE20",
    }));
    prismaMock.setOverride("campaign_coupons.update", () => ({}));
    prismaMock.setOverride("participants_rewards.create", () => ({}));
    prismaMock.setOverride("campaign_coupons.count", () => 5);

    const { processReward } = await import("@/lib/campaign-reward");
    const result = await processReward(10, 42, 1, 1, {
      custom_message: null,
      cash_value: null,
      token_address: null,
      token_symbol: null,
      token_amount: null,
    });
    expect(result.type).toBe("coupon");
    if (result.type === "coupon") {
      expect(result.code).toBe("SAVE20");
      expect(result.remaining).toBe(5);
    }
  });

  it("processReward creates a cash reward record", async () => {
    prismaMock.setOverride("participants_rewards.create", () => ({}));

    const { processReward } = await import("@/lib/campaign-reward");
    const result = await processReward(10, 42, 5, 1, {
      custom_message: null,
      cash_value: 25,
      token_address: null,
      token_symbol: null,
      token_amount: null,
    });
    expect(result.type).toBe("cash");
    if (result.type === "cash") expect(result.value).toBe(25);
  });
});

// ── Stage 8: Entitlement checks ────────────────────────────────────
describe("Stage 8 — member / brand entitlement", () => {
  it("daysLeftUntil computes correct remaining days", async () => {
    const { daysLeftUntil } = await import("@/lib/member-subscription");
    const now = new Date("2026-10-15T00:00:00Z");
    const expiry = new Date("2026-10-25T00:00:00Z");
    expect(daysLeftUntil(expiry, now)).toBe(10);
    expect(daysLeftUntil(null, now)).toBeNull();
    expect(daysLeftUntil(new Date("2026-10-14T00:00:00Z"), now)).toBe(0);
  });

  it("billingPeriod identifies annual vs monthly", async () => {
    const { billingPeriod } = await import("@/lib/billing-period");
    expect(billingPeriod({ unit: "year", days: 365 })).toBe("annual");
    expect(billingPeriod({ unit: "month", days: 30 })).toBe("monthly");
    expect(billingPeriod({ days: 365 })).toBe("annual");
  });

  it("renewalExtensionDays uses plan days or falls back to 30", async () => {
    const { renewalExtensionDays } = await import("@/lib/billing-period");
    expect(renewalExtensionDays({ days: 365 })).toBe(365);
    expect(renewalExtensionDays({ days: 30 })).toBe(30);
    expect(renewalExtensionDays(null)).toBe(30);
    expect(renewalExtensionDays({ days: 30 }, 60)).toBe(60);
  });
});

// ── Stage 9: Checkout log ──────────────────────────────────────────
describe("Stage 9 — checkout event log", () => {
  it("newCheckoutAttemptId returns a valid UUID", async () => {
    const { newCheckoutAttemptId } = await import(
      "@/lib/billing-checkout-log"
    );
    const id = newCheckoutAttemptId();
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});

// ── Full funnel summary ────────────────────────────────────────────
describe("Full funnel smoke", () => {
  it("plan names are deterministic across repeated calls", async () => {
    const { paypalPlanNameFor } = await import("@/lib/billing-paypal-plan");
    const plan = { id: 2, name: "Brand, monthly", price: 9, unit: "month" };
    const a = paypalPlanNameFor(plan);
    const b = paypalPlanNameFor(plan);
    expect(a).toBe(b);
  });
});
