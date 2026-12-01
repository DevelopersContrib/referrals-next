/** Shared billing constants — safe for client + server imports (no Prisma). */
export const TRIAL_DAYS = 14;
export const FREE_DOMAIN_CAP = 1;
export const FREE_PARTICIPANT_CAP = 500;
export const DEFAULT_PAID_PLAN_ID = 2;
export const TRIAL_PLAN_ID = 1;

/** Existing `plans` rows sold on /pricing and /billing. */
export const PUBLIC_SALE_PLAN_IDS = [2, 6, 4, 5] as const;
export const BRAND_MONTHLY_PLAN_ID = 2;
export const BRAND_YEARLY_PLAN_ID = 6;
export const AGENCY_10_PLAN_ID = 4;
export const AGENCY_50_PLAN_ID = 5;
export const UNLIMITED_PLAN_ID = 3;

/** Win-back $1 first-month offer (B16). Never shown on /pricing. */
export const WINBACK_PLAN_ID = 7;

export const PLAN_PUBLIC_NAME: Record<number, string> = {
  2: "Brand, monthly",
  6: "Brand, yearly",
  4: "Agency 10",
  5: "Agency 50",
  3: "Premium Unlimited",
  7: "Brand, monthly — $1 first month",
};

// ── Annual discount plan (REF-ANN-01) ──────────────────────────────
//
// The annual option is gated on ANNUAL_BRAND_PAYPAL_PLAN_ID being set.
// When the env var is absent the annual toggle never renders and monthly
// checkout is completely unchanged.
//
// Required env vars (set by Maida / Lee in Vercel + PayPal):
//   ANNUAL_BRAND_PAYPAL_PLAN_ID  — PayPal billing-plan id for the annual
//       brand subscription (YEAR interval, 1 cycle, price TBD).
//   ANNUAL_BRAND_PRICE_USD       — sticker price shown in the UI, e.g. "99".
//       Falls back to the DB `plans.price` for BRAND_YEARLY_PLAN_ID if unset.

/**
 * True when the operator has configured the annual discount option.
 * Check at request time — never cache across requests.
 */
export function isAnnualBrandEnabled(): boolean {
  return getAnnualBrandPaypalPlanId() !== null;
}

/**
 * Pre-created PayPal billing-plan id for the annual brand subscription.
 * Returns null when the annual option is not configured.
 * Empty / whitespace-only values are treated as unset.
 */
export function getAnnualBrandPaypalPlanId(): string | null {
  const raw = (process.env.ANNUAL_BRAND_PAYPAL_PLAN_ID ?? "").trim();
  return raw.length > 0 ? raw : null;
}

/**
 * Sticker price for the annual brand plan, read from env.
 * Returns null when not configured (the UI should read from the DB row).
 */
export function getAnnualBrandPriceUsd(): number | null {
  const raw = process.env.ANNUAL_BRAND_PRICE_USD;
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * The yearly brand price the buyer should see: env sticker when set,
 * otherwise the DB plan-6 price passed in.
 *
 * Every surface that shows the annual amount — plan checkout toggle,
 * brand billing page, /billing catalog — should call this instead of
 * inlining `getAnnualBrandPriceUsd() ?? dbPrice`.
 */
export function yearlyBrandDisplayPrice(dbYearlyPrice: number): number {
  return getAnnualBrandPriceUsd() ?? dbYearlyPrice;
}

// ── Brand intro $1 first month (REF-INTRO-01) ─────────────────────
//
// Gated on BRAND_INTRO_PAYPAL_PLAN_ID being set. When absent the
// monthly Brand checkout is completely unchanged.
//
// Required env vars (set by Maida / Lee in Vercel + PayPal):
//   BRAND_INTRO_PAYPAL_PLAN_ID — PayPal billing-plan id for the $1
//       intro offer on the existing "Referrals.com Subscription"
//       product: billing cycle 1 = TRIAL, 1 month at $1; billing
//       cycle 2 = REGULAR, monthly $9, no end.
//   BRAND_INTRO_PRICE_USD      — intro price shown in the UI.
//       Defaults to 1 when unset.

/**
 * True when the operator has configured the $1 intro offer.
 * Check at request time, never cache across requests.
 */
export function isBrandIntroEnabled(): boolean {
  return getBrandIntroPaypalPlanId() !== null;
}

/**
 * Pre-created PayPal billing-plan id for the Brand $1 intro offer.
 * Returns null when the offer is not configured.
 * Empty / whitespace-only values are treated as unset.
 */
export function getBrandIntroPaypalPlanId(): string | null {
  const raw = (process.env.BRAND_INTRO_PAYPAL_PLAN_ID ?? "").trim();
  return raw.length > 0 ? raw : null;
}

/**
 * Intro price the buyer pays for the first month.
 * Reads from BRAND_INTRO_PRICE_USD, defaults to 1.
 */
export function getBrandIntroPriceUsd(): number {
  const raw = process.env.BRAND_INTRO_PRICE_USD;
  if (!raw) return 1;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** Regular monthly price after the intro trial ends. */
export const BRAND_REGULAR_MONTHLY_PRICE_USD = 9;
