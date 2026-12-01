/**
 * Lucille — paid annual brand smoke.
 *
 * Offline fixture. Confirms the subscriber report calls her brand annual
 * and that a monthly renewal still adds 30 days. Does not edit .env,
 * delete the monthly plan, or change anyone's plan id.
 *
 *   npx tsx scripts/smoke-annual-brand.ts
 */
import {
  BRAND_MONTHLY_PLAN_ID,
  BRAND_YEARLY_PLAN_ID,
  PUBLIC_SALE_PLAN_IDS,
  UNLIMITED_PLAN_ID,
} from "../src/lib/billing-constants";
import {
  billingPeriod,
  type BillingPeriod,
} from "../src/lib/billing-period";
import { renewalExtensionDays } from "../src/lib/billing-period";

let failures = 0;

function fail(msg: string) {
  console.error(`FAIL: ${msg}`);
  failures += 1;
}

function pass(msg: string) {
  console.log(`OK: ${msg}`);
}

function addDays(from: Date, days: number): Date {
  const next = new Date(from);
  next.setDate(next.getDate() + days);
  return next;
}

type Fixture = {
  name: string;
  email: string;
  brand: string;
  planId: number;
  planName: string;
  plan: { unit: string; days: number; price: number };
};

function reportRow(row: Fixture): {
  name: string;
  email: string;
  brand: string;
  planId: number;
  planName: string;
  period: BillingPeriod;
  renewalDays: number;
} {
  return {
    name: row.name,
    email: row.email,
    brand: row.brand,
    planId: row.planId,
    planName: row.planName,
    period: billingPeriod(row.plan),
    renewalDays: renewalExtensionDays(row.plan),
  };
}

const lucille: Fixture = {
  name: "Lucille",
  email: "lucille@example.com",
  brand: "lucille-brand",
  planId: BRAND_YEARLY_PLAN_ID,
  planName: "Brand, yearly",
  // Older catalog rows keep unit=month. Days decide the period.
  plan: { unit: "month", days: 365, price: 99 },
};

const monthlyMember: Fixture = {
  name: "Monthly member",
  email: "monthly@example.com",
  brand: "monthly-brand",
  planId: BRAND_MONTHLY_PLAN_ID,
  planName: "Brand, monthly",
  plan: { unit: "month", days: 30, price: 9 },
};

const unlimited: Fixture = {
  name: "Unlimited member",
  email: "unlimited@example.com",
  brand: "unlimited-account",
  planId: UNLIMITED_PLAN_ID,
  planName: "Premium Unlimited",
  plan: { unit: "year", days: 365, price: 1999 },
};

console.log("\n=== Subscriber report (fixture) ===\n");
console.log("name,email,brand,plan_id,plan,period,renewal_days");

const rows = [lucille, monthlyMember, unlimited].map(reportRow);
for (const row of rows) {
  console.log(
    [row.name, row.email, row.brand, row.planId, `"${row.planName}"`, row.period, row.renewalDays].join(","),
  );
}

console.log("\n=== Checks ===\n");

const lucilleRow = rows[0];
const monthlyRow = rows[1];
const unlimitedRow = rows[2];

if (lucilleRow.period === "annual" && lucilleRow.planId === BRAND_YEARLY_PLAN_ID) {
  pass(`Lucille ${lucilleRow.brand} reports annual on plan ${lucilleRow.planId}`);
} else {
  fail(`Lucille should report annual on plan ${BRAND_YEARLY_PLAN_ID}, got ${lucilleRow.period} plan ${lucilleRow.planId}`);
}

if (monthlyRow.period === "monthly" && monthlyRow.planId === BRAND_MONTHLY_PLAN_ID) {
  pass(`monthly brand stays monthly on plan ${monthlyRow.planId}`);
} else {
  fail(`monthly brand changed: period ${monthlyRow.period}, plan ${monthlyRow.planId}`);
}

if (unlimitedRow.period === "annual" && unlimitedRow.planId === UNLIMITED_PLAN_ID) {
  pass("Premium Unlimited stays on its own annual plan");
} else {
  fail(`Unlimited plan was rewritten: period ${unlimitedRow.period}, plan ${unlimitedRow.planId}`);
}

if (
  PUBLIC_SALE_PLAN_IDS.includes(BRAND_MONTHLY_PLAN_ID) &&
  PUBLIC_SALE_PLAN_IDS.includes(BRAND_YEARLY_PLAN_ID)
) {
  pass("monthly and yearly brand plans are both still for sale");
} else {
  fail("a sale plan was removed from PUBLIC_SALE_PLAN_IDS");
}

const start = new Date("2027-06-15T00:00:00Z");
const lucilleNext = addDays(start, lucilleRow.renewalDays);
const monthlyNext = addDays(start, monthlyRow.renewalDays);
const lucilleExpected = addDays(start, 365);
const monthlyExpected = addDays(start, 30);

if (lucilleNext.getTime() === lucilleExpected.getTime()) {
  pass(`Lucille renewal adds 365 days → ${lucilleNext.toISOString().slice(0, 10)}`);
} else {
  fail(`Lucille renewal landed on ${lucilleNext.toISOString()}, expected ${lucilleExpected.toISOString()}`);
}

if (monthlyNext.getTime() === monthlyExpected.getTime()) {
  pass(`monthly renewal adds 30 days → ${monthlyNext.toISOString().slice(0, 10)}`);
} else {
  fail(`monthly renewal landed on ${monthlyNext.toISOString()}, expected ${monthlyExpected.toISOString()}`);
}

if (lucille.planId === BRAND_YEARLY_PLAN_ID && monthlyMember.planId === BRAND_MONTHLY_PLAN_ID) {
  pass("report did not move Lucille or the monthly subscriber onto a different plan");
} else {
  fail("a fixture plan id was changed");
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}

console.log("\nLucille paid annual brand smoke passed. Monthly renewals unchanged.");
