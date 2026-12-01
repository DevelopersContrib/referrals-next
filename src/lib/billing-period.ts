/**
 * Annual vs monthly labeling for reports and renewal length.
 *
 * A plan is annual when its unit says year, or when it covers a full year
 * (360+ days). Every other plan stays monthly. This does not move a
 * subscriber from one plan to another.
 */

export type BillingPeriod = "annual" | "monthly";

export function billingPeriod(plan: {
  unit?: string | null;
  days?: number | null;
}): BillingPeriod {
  const unit = (plan.unit || "").toLowerCase();
  const days = plan.days ?? 0;
  if (unit.includes("year") || days >= 360) return "annual";
  return "monthly";
}

export function billingPeriodLabel(period: BillingPeriod): "Annual" | "Monthly" {
  return period === "annual" ? "Annual" : "Monthly";
}

/**
 * Days added on a renewal. Matches extendPaidSubscriptionPeriod:
 * an explicit override wins, otherwise the plan's days, otherwise 30.
 */
export function renewalExtensionDays(
  plan: { days?: number | null } | null | undefined,
  override?: number,
): number {
  if (override != null) return override;
  const days = plan?.days ?? 0;
  return days > 0 ? days : 30;
}
