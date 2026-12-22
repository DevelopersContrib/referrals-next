import { describe, it, expect } from "vitest";
import {
  isMostPopularIndividual,
  isPublicSalePlan,
  saleCatalogPlans,
  paidCatalogPlans,
  splitPlanAudiences,
  type CatalogPlan,
} from "@/lib/plan-catalog";
import {
  PUBLIC_SALE_PLAN_IDS,
  WINBACK_PLAN_ID,
  UNLIMITED_PLAN_ID,
  BRAND_MONTHLY_PLAN_ID,
  BRAND_YEARLY_PLAN_ID,
  AGENCY_10_PLAN_ID,
  AGENCY_50_PLAN_ID,
  TRIAL_PLAN_ID,
} from "@/lib/billing-constants";

function makePlan(overrides: Partial<CatalogPlan> & { id: number }): CatalogPlan {
  return {
    name: `Plan ${overrides.id}`,
    price: 9,
    unit: "month",
    days: 30,
    no_of_domains: 1,
    campaigns_participants: null,
    ...overrides,
  };
}

const allPlans: CatalogPlan[] = [
  makePlan({ id: TRIAL_PLAN_ID, name: "Trial", price: 0 }),
  makePlan({ id: BRAND_MONTHLY_PLAN_ID, name: "Brand, monthly", price: 9 }),
  makePlan({ id: UNLIMITED_PLAN_ID, name: "Premium Unlimited", price: 29 }),
  makePlan({ id: AGENCY_10_PLAN_ID, name: "Agency 10", price: 49 }),
  makePlan({ id: AGENCY_50_PLAN_ID, name: "Agency 50", price: 149 }),
  makePlan({ id: BRAND_YEARLY_PLAN_ID, name: "Brand, yearly", price: 99, unit: "year", days: 365 }),
  makePlan({ id: WINBACK_PLAN_ID, name: "Brand, monthly — $1 first month", price: 1 }),
];

describe("WINBACK_PLAN_ID is excluded from PUBLIC_SALE_PLAN_IDS", () => {
  it("PUBLIC_SALE_PLAN_IDS does not contain WINBACK_PLAN_ID", () => {
    expect((PUBLIC_SALE_PLAN_IDS as readonly number[]).includes(WINBACK_PLAN_ID)).toBe(false);
  });

  it("PUBLIC_SALE_PLAN_IDS does not contain UNLIMITED_PLAN_ID", () => {
    expect((PUBLIC_SALE_PLAN_IDS as readonly number[]).includes(UNLIMITED_PLAN_ID)).toBe(false);
  });
});

describe("isPublicSalePlan", () => {
  it("returns true for public sale plans", () => {
    for (const id of PUBLIC_SALE_PLAN_IDS) {
      expect(isPublicSalePlan(makePlan({ id }))).toBe(true);
    }
  });

  it("returns false for the winback plan", () => {
    expect(isPublicSalePlan(makePlan({ id: WINBACK_PLAN_ID }))).toBe(false);
  });

  it("returns false for the unlimited plan", () => {
    expect(isPublicSalePlan(makePlan({ id: UNLIMITED_PLAN_ID }))).toBe(false);
  });

  it("returns false for the trial plan", () => {
    expect(isPublicSalePlan(makePlan({ id: TRIAL_PLAN_ID }))).toBe(false);
  });
});

describe("saleCatalogPlans / paidCatalogPlans", () => {
  it("excludes winback plan from full catalog", () => {
    const sale = saleCatalogPlans(allPlans);
    expect(sale.map((p) => p.id)).not.toContain(WINBACK_PLAN_ID);
  });

  it("excludes unlimited plan from full catalog", () => {
    const sale = saleCatalogPlans(allPlans);
    expect(sale.map((p) => p.id)).not.toContain(UNLIMITED_PLAN_ID);
  });

  it("excludes trial (free) plan from full catalog", () => {
    const sale = saleCatalogPlans(allPlans);
    expect(sale.map((p) => p.id)).not.toContain(TRIAL_PLAN_ID);
  });

  it("includes only plans in PUBLIC_SALE_PLAN_IDS with price > 0", () => {
    const sale = saleCatalogPlans(allPlans);
    const ids = sale.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([
      BRAND_MONTHLY_PLAN_ID,
      BRAND_YEARLY_PLAN_ID,
      AGENCY_10_PLAN_ID,
      AGENCY_50_PLAN_ID,
    ]));
    expect(ids).toHaveLength(4);
  });

  it("paidCatalogPlans returns the same set as saleCatalogPlans", () => {
    const sale = saleCatalogPlans(allPlans);
    const paid = paidCatalogPlans(allPlans);
    expect(paid.map((p) => p.id)).toEqual(sale.map((p) => p.id));
  });
});

describe("splitPlanAudiences after paidCatalogPlans (hero mockup path)", () => {
  it("hero individuals never include the winback plan", () => {
    const { individuals } = splitPlanAudiences(paidCatalogPlans(allPlans));
    expect(individuals.map((p) => p.id)).not.toContain(WINBACK_PLAN_ID);
  });

  it("hero individuals never include the unlimited plan", () => {
    const { individuals } = splitPlanAudiences(paidCatalogPlans(allPlans));
    expect(individuals.map((p) => p.id)).not.toContain(UNLIMITED_PLAN_ID);
  });

  it("hero individuals contain only public brand plans", () => {
    const { individuals } = splitPlanAudiences(paidCatalogPlans(allPlans));
    const ids = individuals.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([BRAND_MONTHLY_PLAN_ID, BRAND_YEARLY_PLAN_ID]));
    expect(ids).toHaveLength(2);
  });

  it("hero partners contain only agency plans", () => {
    const { partners } = splitPlanAudiences(paidCatalogPlans(allPlans));
    const ids = partners.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([AGENCY_10_PLAN_ID, AGENCY_50_PLAN_ID]));
    expect(ids).toHaveLength(2);
  });
});

describe("isMostPopularIndividual with filtered vs unfiltered plans", () => {
  const brandMonthly = makePlan({ id: BRAND_MONTHLY_PLAN_ID, name: "Brand, monthly", price: 9 });
  const winbackPlan = makePlan({ id: WINBACK_PLAN_ID, name: "Brand, monthly — $1 first month", price: 1 });

  it("picks brand monthly ($9) as most popular when using filtered catalog", () => {
    const publicPlans = paidCatalogPlans(allPlans);
    expect(isMostPopularIndividual(brandMonthly, publicPlans)).toBe(true);
  });

  it("does NOT pick brand monthly when unfiltered list includes cheaper winback plan", () => {
    expect(isMostPopularIndividual(brandMonthly, allPlans)).toBe(false);
  });

  it("winback plan is never the most popular in the filtered catalog", () => {
    const publicPlans = paidCatalogPlans(allPlans);
    expect(isMostPopularIndividual(winbackPlan, publicPlans)).toBe(false);
  });
});
