import { describe, expect, it } from "vitest";
import {
  BRAND_MONTHLY_PLAN_ID,
  BRAND_YEARLY_PLAN_ID,
  PUBLIC_SALE_PLAN_IDS,
} from "@/lib/billing-constants";
import {
  billingPeriod,
  renewalExtensionDays,
} from "@/lib/billing-period";

describe("billing period labels", () => {
  it("labels a 365-day brand plan annual even when unit still says month", () => {
    expect(billingPeriod({ unit: "month", days: 365 })).toBe("annual");
    expect(billingPeriod({ unit: "year", days: 365 })).toBe("annual");
  });

  it("keeps a 30-day brand plan monthly", () => {
    expect(billingPeriod({ unit: "month", days: 30 })).toBe("monthly");
    expect(BRAND_MONTHLY_PLAN_ID).toBe(2);
    expect(PUBLIC_SALE_PLAN_IDS).toContain(BRAND_MONTHLY_PLAN_ID);
    expect(PUBLIC_SALE_PLAN_IDS).toContain(BRAND_YEARLY_PLAN_ID);
  });
});

describe("renewal length", () => {
  it("extends annual by 365 days and monthly by 30", () => {
    expect(renewalExtensionDays({ days: 365 })).toBe(365);
    expect(renewalExtensionDays({ days: 30 })).toBe(30);
    expect(renewalExtensionDays(null)).toBe(30);
  });

  it("honors an explicit day override without changing the plan", () => {
    expect(renewalExtensionDays({ days: 365 }, 30)).toBe(30);
  });
});
