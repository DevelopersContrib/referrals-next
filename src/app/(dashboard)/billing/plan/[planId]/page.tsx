import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { PayPalCheckout } from "@/components/billing/paypal-checkout";
import { BillingPeriodToggle } from "@/components/billing/billing-period-toggle";
import { cn } from "@/lib/utils";
import { getBrandEntitlement, getPrimaryCheckoutBrand } from "@/lib/member-subscription";
import { publicPlanName, type CatalogPlan } from "@/lib/plan-catalog";
import {
  WINBACK_PLAN_ID,
  BRAND_MONTHLY_PLAN_ID,
  BRAND_YEARLY_PLAN_ID,
  isAnnualBrandEnabled,
  yearlyBrandDisplayPrice,
  isBrandIntroEnabled,
  getBrandIntroPriceUsd,
  BRAND_REGULAR_MONTHLY_PRICE_USD,
} from "@/lib/billing-constants";
import { memberHasUsedWinbackOffer } from "@/lib/billing-winback";

export default async function PlanCheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ planId: string }>;
  searchParams: Promise<{ brandId?: string; goLiveCampaign?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin");

  const { planId } = await params;
  const { brandId, goLiveCampaign } = await searchParams;

  const id = parseInt(planId, 10);
  if (Number.isNaN(id)) notFound();

  const plan = await prisma.plans.findUnique({ where: { id } });
  if (!plan) notFound();

  const dbPrice = Number(plan.price ?? 0);
  if (dbPrice <= 0) redirect("/billing");
  // For plan 6 the env sticker overrides the DB price everywhere the buyer sees it.
  const price =
    plan.id === BRAND_YEARLY_PLAN_ID
      ? yearlyBrandDisplayPrice(dbPrice)
      : dbPrice;
  const unit = plan.unit || "month";
  const isPaid = true;
  const isWinback = plan.id === WINBACK_PLAN_ID;
  const isIntro = plan.id === BRAND_MONTHLY_PLAN_ID && isBrandIntroEnabled();
  const introPrice = getBrandIntroPriceUsd();
  const priceLabel = isWinback
    ? "$1 first month, then $9/month"
    : isIntro
      ? `$${introPrice} first month, then $${BRAND_REGULAR_MONTHLY_PRICE_USD}/month`
      : `$${price.toFixed(2)}/${unit}`;
  const memberId = parseInt(session.user.id, 10);
  const parsedBrandId = brandId ? parseInt(brandId, 10) : null;
  const parsedGoLive = goLiveCampaign ? parseInt(goLiveCampaign, 10) : null;
  const goLiveCampaignId =
    parsedGoLive != null && Number.isFinite(parsedGoLive) ? parsedGoLive : null;
  const brand =
    parsedBrandId && Number.isFinite(parsedBrandId)
      ? await prisma.member_urls.findFirst({
          where: {
            id: parsedBrandId,
            member_id: memberId,
          },
          select: { id: true, domain: true },
        })
      : null;
  if (!brand) {
    const primary = await getPrimaryCheckoutBrand(memberId);
    if (primary) {
      redirect(
        `/billing/plan/${plan.id}?brandId=${primary.id}${
          goLiveCampaignId ? `&goLiveCampaign=${goLiveCampaignId}` : ""
        }`,
      );
    }
    redirect("/brands/new");
  }

  // Win-back $1 offer: one use per member.
  if (plan.id === WINBACK_PLAN_ID) {
    const alreadyUsed = await memberHasUsedWinbackOffer(memberId);
    if (alreadyUsed) redirect("/billing");
  }

  // A single-brand plan on a brand that's already live would charge twice.
  if ((plan.no_of_domains ?? 1) === 1) {
    const e = await getBrandEntitlement(brand.id, { applyAdminBypass: false });
    if (e?.isPaid) redirect(`/brands/${brand.id}/billing`);
  }

  const accent = isPaid ? "#926efb" : "#FF5C62";
  const includes = [
    "Remove Referrals.com branding from your widget",
    plan.no_of_domains && plan.no_of_domains > 0
      ? `Up to ${plan.no_of_domains} brand${plan.no_of_domains === 1 ? "" : "s"}`
      : "Add more brands as you grow",
    plan.campaigns_participants && plan.campaigns_participants > 0
      ? `${plan.campaigns_participants.toLocaleString()} participants per campaign`
      : "Unlimited participants once this brand is published",
    "Public campaign pages and leaderboards",
    "Advanced analytics and performance charts",
  ];

  // Annual / monthly toggle: show when the annual env-var gate is on and the
  // current plan is a single-brand plan (monthly or yearly).
  let showBillingToggle = false;
  let monthlyPlan: { price: number } | null = null;
  let annualPlan: { price: number } | null = null;

  if (
    !isWinback &&
    isAnnualBrandEnabled() &&
    (plan.id === BRAND_MONTHLY_PLAN_ID || plan.id === BRAND_YEARLY_PLAN_ID)
  ) {
    const otherPlanId =
      plan.id === BRAND_MONTHLY_PLAN_ID ? BRAND_YEARLY_PLAN_ID : BRAND_MONTHLY_PLAN_ID;
    const otherRow = await prisma.plans.findUnique({
      where: { id: otherPlanId },
      select: { price: true, days: true },
    });
    // Only show the toggle when both plan rows exist with real prices.
    if (otherRow && (otherRow.price ?? 0) > 0) {
      if (plan.id === BRAND_MONTHLY_PLAN_ID) {
        monthlyPlan = { price };
        annualPlan = { price: yearlyBrandDisplayPrice(Number(otherRow.price)) };
      } else {
        annualPlan = { price };
        monthlyPlan = { price: Number(otherRow.price) };
      }
      showBillingToggle = true;
    }
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-5 pb-24 sm:pb-6">
      <Link
        href="/billing"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-brand"
      >
        <ArrowLeftIcon className="size-4" />
        Back to billing
      </Link>

      {/* Stack through 768; side-by-side from lg (1024) so tablet stays single column */}
      <div className="grid min-w-0 gap-5 lg:grid-cols-2 lg:items-stretch">
        {/* Plan details — matches /billing Available Plans cards */}
        <div
          className={cn(
            "relative flex w-full min-w-0 flex-col rounded-2xl border bg-white p-5 shadow-md sm:p-6 lg:p-8",
            isPaid
              ? "border-violet-200/80 ring-2 ring-[#926efb]/25 shadow-xl shadow-violet-200/40"
              : "border-rose-100/90",
          )}
        >
          {isPaid && (
            <div className="pointer-events-none absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r from-[#926efb] via-[#b794f9] to-[#FF5C62]" />
          )}
          {isPaid && (
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#926efb] to-[#7c3aed] px-4 py-1 text-xs font-bold text-white shadow-md">
              Growth checkout
            </span>
          )}

          <div
            className={cn(
              "mb-5 rounded-xl p-4",
              isPaid
                ? "bg-gradient-to-br from-violet-500/10 to-rose-50/20"
                : "bg-gradient-to-br from-rose-500/10 to-orange-50/30",
            )}
          >
            <p
              className={cn(
                "text-xs font-semibold uppercase tracking-wider",
                isPaid ? "text-[#926efb]" : "text-[#FF5C62]",
              )}
            >
              {isPaid ? "Growth plan" : "Plan"}
            </p>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">
              {publicPlanName(plan as CatalogPlan)}
            </h1>
            <div className="mt-3 flex flex-wrap items-baseline gap-1">
              <span className="text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                {isIntro ? `$${introPrice}` : `$${price.toFixed(2)}`}
              </span>
              <span className="text-sm text-gray-500">
                {isIntro
                  ? `first month, then $${BRAND_REGULAR_MONTHLY_PRICE_USD}/month`
                  : `/${unit}`}
                {brand ? ` · ${brand.domain}` : " · per brand"}
              </span>
            </div>
            <p className="mt-2 text-sm text-gray-600">
              {isWinback
                ? "$1 for your first month, then $9/month. Cancel anytime. This brand stays private until payment, then the widget can accept signups."
                : isIntro
                  ? `$${introPrice} first month, then $${BRAND_REGULAR_MONTHLY_PRICE_USD}/month. Cancel anytime. This brand stays private until payment, then the widget can accept signups.`
                  : `${plan.days || 30}-day billing cycle. Cancel anytime. This brand stays private until payment, then the widget can accept signups.`}
            </p>
          </div>

          <ul className="flex-1 space-y-3">
            {includes.map((item) => (
              <li
                key={item}
                className="flex items-start gap-3 text-sm text-gray-700"
              >
                <PlanCheckIcon color={accent} />
                {item}
              </li>
            ))}
          </ul>
        </div>

        {/* Checkout panel */}
        <div
          className={cn(
            "relative flex w-full min-w-0 flex-col rounded-2xl border bg-white p-5 shadow-md sm:p-6 lg:p-8",
            isPaid ? "border-violet-200/80" : "border-rose-100/90",
          )}
        >
          {isPaid ? (
            <>
              {showBillingToggle && monthlyPlan && annualPlan && (
                <BillingPeriodToggle
                  monthlyPlanId={BRAND_MONTHLY_PLAN_ID}
                  annualPlanId={BRAND_YEARLY_PLAN_ID}
                  activePlanId={plan.id}
                  monthlyPrice={`$${monthlyPlan.price.toFixed(2)}`}
                  annualPrice={`$${annualPlan.price.toFixed(2)}`}
                  annualMonthlyEquiv={`$${(annualPlan.price / 12).toFixed(0)}`}
                  annualIsCheaper={annualPlan.price < monthlyPlan.price * 12}
                  brandId={brand.id}
                  goLiveCampaignId={goLiveCampaignId}
                />
              )}
              <div className="mb-5 rounded-xl bg-gradient-to-br from-violet-500/10 to-rose-50/20 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#926efb]">
                  Payment
                </p>
                <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-gray-600">
                    Total today
                  </span>
                  <span className="text-2xl font-bold tracking-tight text-gray-900">
                    {isWinback || isIntro
                      ? `$${(isIntro ? introPrice : 1).toFixed(2)}`
                      : priceLabel}
                  </span>
                </div>
                {(isWinback || isIntro) && (
                  <p className="mt-1 text-sm font-medium text-[#926efb]">
                    Then ${BRAND_REGULAR_MONTHLY_PRICE_USD}/month after the first month
                  </p>
                )}
                {brand?.domain && (
                  <p className="mt-1 text-sm text-gray-500">
                    For brand · {brand.domain}
                  </p>
                )}
              </div>
              <PayPalCheckout
                planId={plan.id}
                brandId={brand.id}
                brandName={brand.domain}
                goLiveCampaignId={goLiveCampaignId}
                priceLabel={priceLabel}
              />
            </>
          ) : (
            <div className="flex flex-1 flex-col justify-center space-y-4">
              <div className="rounded-xl bg-gradient-to-br from-rose-500/10 to-orange-50/30 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#FF5C62]">
                  Not a publish plan
                </p>
                <p className="mt-2 text-sm font-semibold text-gray-900">
                  This plan does not publish a brand.
                </p>
                <p className="mt-1 text-sm text-gray-600">
                  Choose Growth at $9/mo per brand to publish and accept
                  signups. Network (VNOC) domains stay free.
                </p>
              </div>
              <Link
                href="/billing"
                className="flex min-h-11 w-full items-center justify-center rounded-xl bg-[#FF5C62] px-4 py-3 text-center text-sm font-semibold text-white transition-all hover:bg-[#ff4f58] hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5C62]"
              >
                View plans
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PlanCheckIcon({ color }: { color: string }) {
  return (
    <svg
      className="mt-0.5 h-5 w-5 shrink-0"
      style={{ color }}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
    </svg>
  );
}
