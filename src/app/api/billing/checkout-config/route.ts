import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolvePaypalPlanId } from "@/lib/billing-paypal-plan";
import { getBillingPlan } from "@/lib/paypal";
import {
  logCheckoutEvent,
  newCheckoutAttemptId,
} from "@/lib/billing-checkout-log";
import { getPrimaryCheckoutBrand } from "@/lib/member-subscription";
import {
  WINBACK_PLAN_ID,
  BRAND_YEARLY_PLAN_ID,
  BRAND_MONTHLY_PLAN_ID,
  getAnnualBrandPaypalPlanId,
  getAnnualBrandPriceUsd,
  getBrandIntroPaypalPlanId,
  getBrandIntroPriceUsd,
  BRAND_REGULAR_MONTHLY_PRICE_USD,
} from "@/lib/billing-constants";
import { resolveWinbackPaypalPlanId, memberHasUsedWinbackOffer } from "@/lib/billing-winback";

/**
 * GET /api/billing/checkout-config?planId=2
 *
 * Everything the client needs to render PayPal wallet + card buttons. The
 * PayPal client id is public by design (it ships in the SDK URL); the secret
 * never leaves the server.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const planIdParam = req.nextUrl.searchParams.get("planId");
  const brandIdParam = req.nextUrl.searchParams.get("brandId");
  const goLiveParam = req.nextUrl.searchParams.get("goLiveCampaign");
  const planId = Number(planIdParam);
  if (!planIdParam || !Number.isFinite(planId)) {
    return NextResponse.json({ error: "planId is required" }, { status: 400 });
  }

  const plan = await prisma.plans.findUnique({ where: { id: planId } });
  if (!plan) {
    return NextResponse.json({ error: "Plan not found" }, { status: 404 });
  }

  if (!plan.price || plan.price <= 0) {
    return NextResponse.json(
      {
        error:
          "That plan is not available. Choose a paid plan to publish a brand.",
        code: "TRIAL_NOT_VIA_SUBSCRIBE",
      },
      { status: 400 }
    );
  }

  const memberId = parseInt(session.user.id, 10);
  const parsedBrandId = brandIdParam ? Number(brandIdParam) : null;
  let brandId =
    parsedBrandId != null && Number.isFinite(parsedBrandId) ? parsedBrandId : null;
  if (brandId != null) {
    const ownsBrand = await prisma.member_urls.findFirst({
      where: { id: brandId, member_id: memberId },
      select: { id: true },
    });
    if (!ownsBrand) {
      return NextResponse.json({ error: "Brand not found" }, { status: 404 });
    }
  } else {
    const primary = await getPrimaryCheckoutBrand(memberId);
    brandId = primary?.id ?? null;
  }
  if (brandId == null) {
    return NextResponse.json(
      {
        error: "Create a brand before checkout. Payment publishes that brand.",
        code: "BRAND_REQUIRED",
      },
      { status: 400 },
    );
  }

  const attemptId = newCheckoutAttemptId();
  const goLiveCampaign =
    goLiveParam != null && Number.isFinite(Number(goLiveParam))
      ? Number(goLiveParam)
      : null;
  const quotedPrice =
    plan.id === BRAND_YEARLY_PLAN_ID
      ? (getAnnualBrandPriceUsd() ?? plan.price)
      : plan.price;

  await logCheckoutEvent({
    attemptId,
    memberId,
    planId: plan.id,
    brandId,
    eventName: "checkout_created",
    checkoutMode: "in_page",
    metadata: {
      currency: "USD",
      price: quotedPrice,
      source: "billing_plan_page",
      ...(goLiveCampaign ? { goLiveCampaign } : {}),
    },
  });

  const clientId = process.env.PAYPAL_CLIENT_ID;
  if (!clientId) {
    await logCheckoutEvent({
      attemptId,
      memberId,
      planId: plan.id,
      brandId,
      eventName: "server_error",
      checkoutMode: "in_page",
      errorCode: "PAYPAL_NOT_CONFIGURED",
      errorMessage: "PayPal client id is not configured",
    });
    return NextResponse.json(
      { error: "PayPal is not configured", code: "PAYPAL_NOT_CONFIGURED" },
      { status: 503 }
    );
  }

  if (plan.id === WINBACK_PLAN_ID) {
    const alreadyUsed = await memberHasUsedWinbackOffer(memberId);
    if (alreadyUsed) {
      return NextResponse.json(
        { error: "This offer has already been used.", code: "WINBACK_ALREADY_USED" },
        { status: 409 },
      );
    }
  }

  let paypalPlanId: string | null;
  if (plan.id === WINBACK_PLAN_ID) {
    paypalPlanId = await resolveWinbackPaypalPlanId();
  } else if (plan.id === BRAND_YEARLY_PLAN_ID && getAnnualBrandPaypalPlanId()) {
    // Annual brand plan with pre-created PayPal plan: use the env id only.
    // Never fall back to resolvePaypalPlanId (that would auto-create a plan).
    paypalPlanId = getAnnualBrandPaypalPlanId();
  } else if (plan.id === BRAND_MONTHLY_PLAN_ID && getBrandIntroPaypalPlanId()) {
    paypalPlanId = getBrandIntroPaypalPlanId();
  } else {
    paypalPlanId = await resolvePaypalPlanId(plan);
  }

  if (!paypalPlanId) {
    await logCheckoutEvent({
      attemptId,
      memberId,
      planId: plan.id,
      brandId,
      eventName: "server_error",
      checkoutMode: "in_page",
      errorCode: "PAYPAL_PLAN_FAILED",
      errorMessage: "Failed to resolve PayPal billing plan",
    });
    return NextResponse.json(
      { error: "Failed to prepare PayPal billing plan", code: "PAYPAL_PLAN_FAILED" },
      { status: 502 }
    );
  }

  const envGated =
    (plan.id === BRAND_YEARLY_PLAN_ID && getAnnualBrandPaypalPlanId() === paypalPlanId) ||
    (plan.id === BRAND_MONTHLY_PLAN_ID && getBrandIntroPaypalPlanId() === paypalPlanId);
  if (envGated) {
    const liveCheck = await getBillingPlan(paypalPlanId).catch(() => null);
    if (!liveCheck) {
      console.error(
        `[billing] env-gated PayPal plan ${paypalPlanId} is not reachable on PayPal`,
      );
      await logCheckoutEvent({
        attemptId,
        memberId,
        planId: plan.id,
        brandId,
        eventName: "server_error",
        checkoutMode: "in_page",
        errorCode: "PAYPAL_PLAN_NOT_FOUND",
        errorMessage: `Configured PayPal plan is no longer available`,
      });
      return NextResponse.json(
        {
          error: "This plan is temporarily unavailable. Please choose another plan or try again later.",
          code: "PAYPAL_PLAN_NOT_FOUND",
        },
        { status: 503 },
      );
    }
  }

  const isIntro = plan.id === BRAND_MONTHLY_PLAN_ID && !!getBrandIntroPaypalPlanId();
  const displayPrice =
    plan.id === BRAND_YEARLY_PLAN_ID
      ? (getAnnualBrandPriceUsd() ?? plan.price)
      : isIntro
        ? getBrandIntroPriceUsd()
        : plan.price;

  return NextResponse.json({
    attemptId,
    clientId,
    paypalPlanId,
    currency: "USD",
    plan: {
      id: plan.id,
      name: plan.name,
      price: displayPrice,
      unit: plan.unit,
      days: plan.days,
    },
    ...(isIntro
      ? {
          intro: {
            introPrice: getBrandIntroPriceUsd(),
            regularPrice: BRAND_REGULAR_MONTHLY_PRICE_USD,
          },
        }
      : {}),
  });
}
