import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBillingPlan, getSubscription } from "@/lib/paypal";
import { paypalPlanNameFor } from "@/lib/billing-paypal-plan";
import { winbackPaypalPlanName } from "@/lib/billing-winback";
import {
  WINBACK_PLAN_ID,
  BRAND_MONTHLY_PLAN_ID,
  getBrandIntroPaypalPlanId,
} from "@/lib/billing-constants";
import { postVnocAttribution, resolveVnocPlan } from "@/lib/vnoc-attribution";
import { handlePaidEngagementTransition } from "@/lib/engagement";
import { getPrimaryCheckoutBrand, isVnocBrand } from "@/lib/member-subscription";
import { publishCampaignGoLive } from "@/lib/campaign-live";
import {
  logCheckoutEvent,
  newCheckoutAttemptId,
} from "@/lib/billing-checkout-log";
import {
  paypalLastPaymentSyncId,
  shouldApplyPaypalLastPayment,
} from "@/lib/paypal-webhook-verify";
import { renewalExtensionDays } from "@/lib/billing-period";

export type ActivationFailure =
  | "missing_params"
  | "plan_not_found"
  | "paypal_plan_not_found"
  | "subscription_not_active"
  | "plan_mismatch"
  | "brand_not_found"
  | "execution_failed";

export type ActivationResult =
  | { ok: true; alreadyProcessed: boolean }
  | { ok: false; error: ActivationFailure };

/**
 * Apply a completed PayPal subscription to a member.
 *
 * Shared by the PayPal return URL and the in-page (JS SDK) checkout so both
 * paths enforce the same rules: the member always comes from the caller's
 * session, PayPal must consider the subscription live, a known PayPal plan must
 * map to the plan being claimed, and re-processing the same subscription must
 * not stack payments or extend expiry.
 */
export async function activatePaidSubscription(opts: {
  memberId: number;
  planId: number;
  brandId?: number | null;
  goLiveCampaignId?: number | null;
  subscriptionId: string;
  attemptId?: string | null;
  checkoutMode?: "in_page" | "redirect" | "webhook";
}): Promise<ActivationResult> {
  const { memberId, subscriptionId } = opts;
  const existingAttempt = await prisma.billing_checkout_attempts.findFirst({
    where: {
      member_id: memberId,
      plan_id: opts.planId,
      OR: [
        ...(opts.attemptId ? [{ attempt_id: opts.attemptId }] : []),
        { paypal_subscription_id: subscriptionId },
      ],
    },
    orderBy: { id: "desc" },
    select: { attempt_id: true, checkout_mode: true },
  });
  const attemptId =
    existingAttempt?.attempt_id ||
    (/^[0-9a-f-]{36}$/i.test(opts.attemptId || "")
      ? opts.attemptId!
      : newCheckoutAttemptId());
  const checkoutMode =
    opts.checkoutMode ??
    (existingAttempt?.checkout_mode === "redirect"
      ? "redirect"
      : existingAttempt?.checkout_mode === "webhook"
        ? "webhook"
        : "in_page");

  const log = (
    eventName:
      | "activation_started"
      | "activated"
      | "brand_missing"
      | "server_error",
    extra?: { errorCode?: string; errorMessage?: string; replay?: boolean },
  ) =>
    logCheckoutEvent({
      attemptId,
      memberId,
      planId: opts.planId,
      brandId: opts.brandId,
      eventName,
      checkoutMode,
      paypalSubscriptionId: subscriptionId,
      errorCode: extra?.errorCode,
      errorMessage: extra?.errorMessage,
      metadata: extra?.replay ? { replay: true } : undefined,
    });

  if (!subscriptionId || !Number.isFinite(opts.planId)) {
    await log("server_error", {
      errorCode: "missing_params",
      errorMessage: "Missing subscription id or plan id",
    });
    return { ok: false, error: "missing_params" };
  }

  try {
    await log("activation_started");
    const plan = await prisma.plans.findUnique({ where: { id: opts.planId } });
    if (!plan) {
      await log("server_error", {
        errorCode: "plan_not_found",
        errorMessage: "Internal plan not found",
      });
      return { ok: false, error: "plan_not_found" };
    }

    const alreadyProcessed = await prisma.member_payment.findFirst({
      where: { transaction_id: subscriptionId },
    });
    if (alreadyProcessed) {
      await log("activated", { replay: true });
      return { ok: true, alreadyProcessed: true };
    }

    const subscription = await getSubscription(subscriptionId);
    const paypalPlanId = subscription.plan_id as string | undefined;
    const status = (subscription.status as string | undefined)?.toUpperCase();

    if (!paypalPlanId) {
      console.error("PayPal subscription missing plan_id:", subscription);
      await log("server_error", {
        errorCode: "paypal_plan_not_found",
        errorMessage: "PayPal subscription is missing plan_id",
      });
      return { ok: false, error: "paypal_plan_not_found" };
    }

    if (status && !["ACTIVE", "APPROVED"].includes(status)) {
      await log("server_error", {
        errorCode: "subscription_not_active",
        errorMessage: `PayPal subscription status is ${status}`,
      });
      return { ok: false, error: "subscription_not_active" };
    }

    const knownMapping = await prisma.member_plan.findFirst({
      where: { paypal_plan_id: paypalPlanId },
      orderBy: { id: "desc" },
    });
    if (knownMapping && knownMapping.payment_id !== plan.id) {
      console.error(
        `[billing] plan mismatch: paypal plan ${paypalPlanId} maps to ${knownMapping.payment_id}, claimed ${plan.id}`
      );
      await log("server_error", {
        errorCode: "plan_mismatch",
        errorMessage: "PayPal plan maps to a different internal plan",
      });
      return { ok: false, error: "plan_mismatch" };
    }
    if (!knownMapping) {
      // Env-gated plans are created by Maida in PayPal directly, so their
      // names won't match the auto-generated format. Trust the env var.
      const introId = getBrandIntroPaypalPlanId();
      const isEnvGatedIntroPlan =
        plan.id === BRAND_MONTHLY_PLAN_ID &&
        introId != null &&
        paypalPlanId === introId;

      if (!isEnvGatedIntroPlan) {
        // First sale of this PayPal plan: it must be the plan we created for
        // this internal plan (its name carries our plan id and price).
        const paypalPlan = (await getBillingPlan(paypalPlanId).catch(() => null)) as
          | { name?: string }
          | null;
        const expectedName = plan.id === WINBACK_PLAN_ID
          ? winbackPaypalPlanName()
          : paypalPlanNameFor(plan);
        if (paypalPlan?.name !== expectedName) {
          console.error(
            `[billing] plan mismatch: paypal plan ${paypalPlanId} is not the plan for ${plan.id}`
          );
          await log("server_error", {
            errorCode: "plan_mismatch",
            errorMessage: "PayPal plan is not the plan created for this internal plan",
          });
          return { ok: false, error: "plan_mismatch" };
        }
      }
    }

    let resolvedBrandId = opts.brandId ?? null;
    if (!resolvedBrandId && attemptId) {
      const attempt = await prisma.billing_checkout_attempts.findFirst({
        where: { attempt_id: attemptId },
        orderBy: { id: "desc" },
        select: { brand_id: true },
      });
      resolvedBrandId = attempt?.brand_id ?? null;
    }
    if (!resolvedBrandId) {
      const primary = await getPrimaryCheckoutBrand(memberId);
      resolvedBrandId = primary?.id ?? null;
    }
    let stampBrandId: number | null = resolvedBrandId;
    if (resolvedBrandId) {
      const brand = await prisma.member_urls.findFirst({
        where: { id: resolvedBrandId, member_id: memberId },
        select: { id: true, in_vnoc: true, vnoc_id: true },
      });
      if (!brand) {
        await log("server_error", {
          errorCode: "brand_not_found",
          errorMessage: "Brand does not belong to the authenticated member",
        });
        return { ok: false, error: "brand_not_found" };
      }
      if (isVnocBrand(brand)) {
        stampBrandId = null;
      }
    }

    const now = new Date();
    const expiry = new Date(now);
    expiry.setDate(expiry.getDate() + (plan.days || 30));

    await prisma.member_plan.create({
      data: {
        member_id: memberId,
        paypal_plan_id: paypalPlanId,
        paypal_agreement_id: subscriptionId,
        payment_id: plan.id,
        date_added: now,
      },
    });

    if (stampBrandId) {
      await prisma.url_plan.create({
        data: {
          url_id: stampBrandId,
          member_id: memberId,
          paypal_plan_id: paypalPlanId,
          paypal_agreement_id: subscriptionId,
          payment_id: plan.id,
          date_added: now,
        },
      });
      // Never shorten time the brand already paid for.
      const current = await prisma.member_urls.findUnique({
        where: { id: stampBrandId },
        select: { plan_expiry: true },
      });
      const brandExpiry =
        current?.plan_expiry && current.plan_expiry > now
          ? new Date(current.plan_expiry.getTime() + (plan.days || 30) * 86_400_000)
          : expiry;
      await prisma.member_urls.update({
        where: { id: stampBrandId },
        data: { plan_expiry: brandExpiry },
      });
    }

    const coversAccount = (plan.no_of_domains ?? 1) !== 1;
    await prisma.member_payment.create({
      data: {
        member_id: memberId,
        amount: plan.price,
        datetime_created: now,
        status: "completed",
        transaction_id: subscriptionId,
        currency: "USD",
        plan_expiry: expiry,
        // Per-brand billing history; agency plans pay for the account.
        url_id: coversAccount ? null : stampBrandId,
      },
    });

    await prisma.members.update({
      where: { id: memberId },
      data: {
        is_verified: true,
        ...(coversAccount || !stampBrandId
          ? { plan_id: plan.id, plan_expiry: expiry }
          : {}),
      },
    });

    const priceUsd = plan.price ?? 0;
    const billing = (plan.days || 30) >= 365 ? "year" : "month";
    const mapped = resolveVnocPlan(priceUsd, billing);
    after(() =>
      postVnocAttribution({
        product: mapped?.product ?? "referrals",
        eventType: "paid",
        eventValueUsd: priceUsd,
        refExternalId: subscriptionId,
        planSlug: mapped?.planSlug,
        paymentMethod: "paypal",
      })
    );

    await log("activated");
    if (!resolvedBrandId) {
      await log("brand_missing", {
        errorMessage:
          "Checkout completed without brandId — account activated only",
      });
    }

    if (opts.goLiveCampaignId) {
      const goLiveBrandId = stampBrandId ?? resolvedBrandId;
      if (goLiveBrandId) {
        try {
          await publishCampaignGoLive({
            memberId,
            campaignId: opts.goLiveCampaignId,
            brandId: goLiveBrandId,
          });
        } catch (goLiveErr) {
          console.error("[billing] go-live after payment failed:", goLiveErr);
        }
      }
    }

    if (!alreadyProcessed) {
      try {
        await handlePaidEngagementTransition(memberId);
      } catch (engagementError) {
        console.error("[billing] paid engagement transition failed:", engagementError);
      }
    }
    return { ok: true, alreadyProcessed: false };
  } catch (error) {
    console.error("[billing] subscription activation error:", error);
    await log("server_error", {
      errorCode: "execution_failed",
      errorMessage: error instanceof Error ? error.message : "Unknown activation error",
    });
    return { ok: false, error: "execution_failed" };
  }
}

/**
 * Webhook path: resolve brand_id from the checkout attempt and activate once.
 * Idempotent — safe on ACTIVATED and first SALE.COMPLETED.
 */
export async function activatePaidSubscriptionFromWebhook(
  subscriptionId: string,
): Promise<ActivationResult | { ok: false; error: "checkout_attempt_not_found" }> {
  const existingPlan = await prisma.member_plan.findFirst({
    where: { paypal_agreement_id: subscriptionId },
    select: { id: true },
  });
  if (existingPlan) {
    return { ok: true, alreadyProcessed: true };
  }

  const attempt = await prisma.billing_checkout_attempts.findFirst({
    where: { paypal_subscription_id: subscriptionId },
    orderBy: { id: "desc" },
    select: {
      attempt_id: true,
      member_id: true,
      plan_id: true,
      brand_id: true,
    },
  });
  if (!attempt) {
    return { ok: false, error: "checkout_attempt_not_found" };
  }

  return activatePaidSubscription({
    memberId: attempt.member_id,
    planId: attempt.plan_id,
    brandId: attempt.brand_id,
    goLiveCampaignId: await readGoLiveCampaignFromAttempt(attempt.attempt_id),
    subscriptionId,
    attemptId: attempt.attempt_id,
    checkoutMode: "webhook",
  });
}

async function readGoLiveCampaignFromAttempt(
  attemptId: string,
): Promise<number | null> {
  const row = await prisma.billing_checkout_events.findFirst({
    where: { attempt_id: attemptId, event_name: "checkout_created" },
    orderBy: { id: "desc" },
    select: { metadata_json: true },
  });
  if (!row?.metadata_json) return null;
  try {
    const meta = JSON.parse(row.metadata_json) as { goLiveCampaign?: number };
    const id = Number(meta.goLiveCampaign);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

/** Extend paid period on renewal — per-brand when url_plan exists, else member-level. */
export async function extendPaidSubscriptionPeriod(
  agreementId: string,
  days?: number,
) {
  const mapped = await prisma.member_plan.findFirst({
    where: { paypal_agreement_id: agreementId },
    select: { payment_id: true },
  });
  const mappedPlan = mapped?.payment_id
    ? await prisma.plans.findUnique({
        where: { id: mapped.payment_id },
        select: { days: true, no_of_domains: true },
      })
    : null;
  days = renewalExtensionDays(mappedPlan, days);

  const now = Date.now();
  const urlPlans = await prisma.url_plan.findMany({
    where: { paypal_agreement_id: agreementId },
    select: { url_id: true },
  });

  if (urlPlans.length > 0) {
    for (const { url_id } of urlPlans) {
      const brand = await prisma.member_urls.findUnique({
        where: { id: url_id },
        select: { plan_expiry: true },
      });
      const currentExpiry = brand?.plan_expiry
        ? new Date(brand.plan_expiry)
        : new Date();
      const newExpiry = new Date(Math.max(currentExpiry.getTime(), now));
      newExpiry.setDate(newExpiry.getDate() + days);
      await prisma.member_urls.update({
        where: { id: url_id },
        data: { plan_expiry: newExpiry },
      });
    }
  }

  // A single-brand renewal pays for that brand only. Extending the account
  // too would revive a lapsed agency plan for free.
  if (urlPlans.length > 0 && (mappedPlan?.no_of_domains ?? 1) === 1) return;

  const memberPlan = await prisma.member_plan.findFirst({
    where: { paypal_agreement_id: agreementId },
    select: { member_id: true },
  });
  if (!memberPlan) return;

  const member = await prisma.members.findUnique({
    where: { id: memberPlan.member_id },
    select: { plan_expiry: true },
  });
  const currentExpiry = member?.plan_expiry
    ? new Date(member.plan_expiry)
    : new Date();
  const newExpiry = new Date(Math.max(currentExpiry.getTime(), now));
  newExpiry.setDate(newExpiry.getDate() + days);

  await prisma.members.update({
    where: { id: memberPlan.member_id },
    data: { plan_expiry: newExpiry },
  });
}

/** Sentinel prefix on agreement_cancel for subscriptions PayPal no longer knows. */
export const NOT_FOUND_CANCEL_PREFIX = "notfound:";

export function isNotFoundCancel(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(NOT_FOUND_CANCEL_PREFIX);
}

/**
 * Align DB with PayPal when webhooks were dropped: mark activate/cancel,
 * and apply a missed renewal once (idempotent via member_payment.transaction_id).
 */
export async function syncPaypalAgreement(agreementId: string): Promise<{
  status: string | null;
  extended: boolean;
  markedCancelled: boolean;
}> {
  const subscription = await getSubscription(agreementId);

  if (subscription._notFound) {
    console.warn(
      `[billing] PayPal subscription ${agreementId} returned 404 — marking as cancelled`,
    );
    const stamp = `${NOT_FOUND_CANCEL_PREFIX}${new Date().toISOString()}`;
    await prisma.member_plan.updateMany({
      where: { paypal_agreement_id: agreementId, agreement_cancel: null },
      data: { agreement_cancel: stamp },
    });
    await prisma.url_plan.updateMany({
      where: { paypal_agreement_id: agreementId, agreement_cancel: null },
      data: { agreement_cancel: stamp },
    });
    return { status: "NOT_FOUND", extended: false, markedCancelled: true };
  }

  const status = String(subscription.status ?? "").toUpperCase();
  if (!status) {
    return { status: null, extended: false, markedCancelled: false };
  }

  const nowIso = new Date().toISOString();

  if (status === "ACTIVE" || status === "APPROVED") {
    await prisma.member_plan.updateMany({
      where: { paypal_agreement_id: agreementId, agreement_activate: null },
      data: { agreement_activate: nowIso },
    });
    await prisma.url_plan.updateMany({
      where: { paypal_agreement_id: agreementId, agreement_activate: null },
      data: { agreement_activate: nowIso },
    });
  }

  if (status === "CANCELLED" || status === "SUSPENDED" || status === "EXPIRED") {
    await prisma.member_plan.updateMany({
      where: { paypal_agreement_id: agreementId, agreement_cancel: null },
      data: { agreement_cancel: nowIso },
    });
    await prisma.url_plan.updateMany({
      where: { paypal_agreement_id: agreementId, agreement_cancel: null },
      data: { agreement_cancel: nowIso },
    });
    return { status, extended: false, markedCancelled: true };
  }

  const lastPaymentTime = subscription.billing_info?.last_payment?.time;
  if (!lastPaymentTime) {
    return { status, extended: false, markedCancelled: false };
  }
  const lastPaymentAt = new Date(lastPaymentTime);
  if (Number.isNaN(lastPaymentAt.getTime())) {
    return { status, extended: false, markedCancelled: false };
  }

  const memberPlan = await prisma.member_plan.findFirst({
    where: { paypal_agreement_id: agreementId },
    orderBy: { date_added: "asc" },
    select: { member_id: true, date_added: true },
  });
  if (!memberPlan) {
    return { status, extended: false, markedCancelled: false };
  }

  const syncId = paypalLastPaymentSyncId(agreementId, lastPaymentAt);
  const alreadyLogged = await prisma.member_payment.findFirst({
    where: {
      member_id: memberPlan.member_id,
      OR: [
        { transaction_id: syncId },
        {
          datetime_created: {
            gte: new Date(lastPaymentAt.getTime() - 86_400_000),
            lte: new Date(lastPaymentAt.getTime() + 86_400_000),
          },
        },
      ],
    },
    orderBy: { id: "asc" },
    select: { id: true },
  });

  const brandStamp = await prisma.url_plan.findFirst({
    where: { paypal_agreement_id: agreementId },
    orderBy: { id: "desc" },
    select: { url_id: true },
  });
  if (brandStamp?.url_id) {
    const brand = await prisma.member_urls.findUnique({
      where: { id: brandStamp.url_id },
      select: { plan_expiry: true },
    });
    const expiry = brand?.plan_expiry ? new Date(brand.plan_expiry) : null;
    if (expiry && expiry.getTime() > lastPaymentAt.getTime() + 20 * 86_400_000) {
      return { status, extended: false, markedCancelled: false };
    }
  }

  if (
    !shouldApplyPaypalLastPayment({
      activatedAt: memberPlan.date_added,
      lastPaymentAt,
      alreadyLogged: Boolean(alreadyLogged),
    })
  ) {
    return { status, extended: false, markedCancelled: false };
  }

  const amount = parseFloat(subscription.billing_info?.last_payment?.amount?.value || "0");

  await prisma.member_payment.create({
    data: {
      member_id: memberPlan.member_id,
      amount: Number.isFinite(amount) ? amount : 0,
      datetime_created: lastPaymentAt,
      status: "completed",
      transaction_id: syncId,
      currency: subscription.billing_info?.last_payment?.amount?.currency_code || "USD",
      url_id: brandStamp?.url_id ?? null,
    },
  });

  await extendPaidSubscriptionPeriod(agreementId);
  return { status, extended: true, markedCancelled: false };
}
