import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const db = vi.hoisted(() => ({
  members: { findUnique: vi.fn(async () => ({ plan_id: 0 })) },
  plans: { findMany: vi.fn(async () => []) },
  member_plan: { findFirst: vi.fn() },
  member_payment: { findMany: vi.fn(async () => []) },
}));
const isAdmin = vi.hoisted(() => vi.fn());
const sub = vi.hoisted(() => ({
  getMemberEntitlement: vi.fn(async () => ({ status: "unpaid", isPaid: false, planExpiry: null, daysLeft: null })),
  getPrimaryCheckoutBrand: vi.fn(async () => null),
  listMemberBrandBilling: vi.fn(async () => [
    { brandId: 1, domain: "acme.com", status: "private", planExpiry: null, subscriptionId: null, checkoutPlanId: 1 },
  ]),
}));
vi.mock("@/lib/prisma", () => ({ prisma: db, withPoolParams: (url: string) => url }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "7" } }) }));
vi.mock("@/lib/platform-admin", () => ({ memberIdIsPlatformAdmin: isAdmin }));
vi.mock("@/lib/member-subscription", () => sub);
vi.mock("@/components/billing/billing-error-banner", () => ({ BillingErrorBanner: () => null }));
vi.mock("@/components/billing/billing-subscription-actions", () => ({ BillingSubscriptionActions: () => null }));

import BillingPage from "./page";

const render = async () =>
  renderToStaticMarkup(await BillingPage({ searchParams: Promise.resolve({}) }));

describe("Billing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.member_plan.findFirst.mockResolvedValue(null);
  });

  it("shows a team account nothing to pay, without looking up its brands", async () => {
    isAdmin.mockResolvedValue(true);
    expect(await render()).toContain("Nothing to pay");
    expect(sub.listMemberBrandBilling).not.toHaveBeenCalled();
    expect(sub.getPrimaryCheckoutBrand).not.toHaveBeenCalled();
  });

  it("still shows a team account its running subscription", async () => {
    isAdmin.mockResolvedValue(true);
    db.member_plan.findFirst.mockResolvedValue({ paypal_agreement_id: "I-TEST", agreement_cancel: null });
    expect(await render()).not.toContain("Nothing to pay");
  });

  it("shows customers their brands to pay for", async () => {
    isAdmin.mockResolvedValue(false);
    const html = await render();
    expect(html).toContain("acme.com");
    expect(html).toContain("Publish");
    expect(html).not.toContain("Nothing to pay");
  });
});
