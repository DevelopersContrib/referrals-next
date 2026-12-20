import { NextResponse } from "next/server";
import {
  BRAND_MONTHLY_PLAN_ID,
  BRAND_YEARLY_PLAN_ID,
  getAnnualBrandPaypalPlanId,
  getBrandIntroPaypalPlanId,
} from "@/lib/billing-constants";
import { logCheckoutEvent } from "@/lib/billing-checkout-log";
import { isPaypalPlanLive } from "@/lib/billing-plan-cache";

export const PAYPAL_PLAN_NOT_FOUND_CODE = "PAYPAL_PLAN_NOT_FOUND";

const PLAN_UNAVAILABLE_MESSAGE =
  "This plan is temporarily unavailable. Please choose another plan or try again later.";

export function isEnvGatedPaypalPlan(planId: number, paypalPlanId: string): boolean {
  return (
    (planId === BRAND_YEARLY_PLAN_ID &&
      getAnnualBrandPaypalPlanId() === paypalPlanId) ||
    (planId === BRAND_MONTHLY_PLAN_ID &&
      getBrandIntroPaypalPlanId() === paypalPlanId)
  );
}

/**
 * Returns a 503 NextResponse when an env-gated PayPal plan ID is missing on
 * PayPal, or null when checkout may proceed.
 */
export async function guardEnvGatedPaypalPlan(opts: {
  attemptId: string;
  memberId: number;
  planId: number;
  brandId: number;
  paypalPlanId: string;
  checkoutMode: "in_page" | "redirect";
}): Promise<NextResponse | null> {
  if (!isEnvGatedPaypalPlan(opts.planId, opts.paypalPlanId)) {
    return null;
  }

  if (await isPaypalPlanLive(opts.paypalPlanId)) {
    return null;
  }

  console.error(
    `[billing] env-gated PayPal plan ${opts.paypalPlanId} is not reachable on PayPal`,
  );
  await logCheckoutEvent({
    attemptId: opts.attemptId,
    memberId: opts.memberId,
    planId: opts.planId,
    brandId: opts.brandId,
    eventName: "server_error",
    checkoutMode: opts.checkoutMode,
    errorCode: PAYPAL_PLAN_NOT_FOUND_CODE,
    errorMessage: "Configured PayPal plan is no longer available",
  });

  return NextResponse.json(
    {
      error: PLAN_UNAVAILABLE_MESSAGE,
      code: PAYPAL_PLAN_NOT_FOUND_CODE,
    },
    { status: 503 },
  );
}
