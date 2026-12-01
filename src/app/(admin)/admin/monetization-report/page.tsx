import {
  getMrr,
  getStrandedSubscribers,
  getPaypalCrossCheck,
  getCheckoutHealth,
  getWebhookHealth,
  getUnpaidBrandStats,
  getOrphanPaymentStats,
  getSubscribersByPlanCounts,
  getSupportSummary,
  getIntroTrialStats,
} from "@/lib/monetization-report";
import { billingPeriodLabel } from "@/lib/billing-period";
import { fmtNumber as fmt, fmtMoney as money } from "@/lib/admin-format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DollarSign,
  AlertTriangle,
  CreditCard,
  ShoppingCart,
  Webhook,
  Users,
  FileQuestion,
  Crown,
  LifeBuoy,
  Clock,
} from "lucide-react";

export const dynamic = "force-dynamic";

function asOf() {
  return new Date().toLocaleString("en-US", {
    timeZone: "America/Vancouver",
    dateStyle: "full",
    timeStyle: "short",
  });
}

function Def({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-0.5 text-xs italic text-muted-foreground">{children}</p>
  );
}

function Metric({
  label,
  value,
  warn,
}: {
  label: string;
  value: string;
  warn?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-0.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span
        className={`text-sm font-semibold tabular-nums ${warn ? "text-rose-600" : ""}`}
      >
        {value}
      </span>
    </div>
  );
}

export default async function MonetizationReportPage() {
  const [
    mrr,
    stranded,
    paypalCross,
    checkout,
    webhooks,
    unpaid,
    orphans,
    subscribersByPlan,
    support,
    introTrialStats,
  ] = await Promise.all([
    getMrr(),
    getStrandedSubscribers(),
    getPaypalCrossCheck(),
    getCheckoutHealth(),
    getWebhookHealth(),
    getUnpaidBrandStats(),
    getOrphanPaymentStats(),
    getSubscribersByPlanCounts(),
    getSupportSummary(),
    getIntroTrialStats(),
  ]);

  const totalSubscribers = subscribersByPlan.reduce(
    (sum, p) => sum + p.count,
    0,
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">Monetization Report</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          <Clock className="mr-1 inline size-3.5" />
          As of {asOf()} (America/Vancouver). All figures computed live from the
          database.
        </p>
      </div>

      {/* ── 1. MRR ────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <DollarSign className="size-4 text-emerald-600" />
            Monthly Recurring Revenue (MRR)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-3xl font-bold tabular-nums">
            {money(mrr, { fractionDigits: 2 })}
          </p>
          <Def>
            Sum of all active PayPal subscriptions (agreement activated, not
            cancelled) across url_plan and member_plan, VNOC-excluded, yearly
            plans normalised to monthly, de-duplicated by agreement id,
            admin/test accounts excluded.
          </Def>
          {mrr === 0 && (
            <p className="mt-2 rounded bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-800">
              ⚠ MRR is $0 — check whether stranded subscribers (below) have
              paid time but no active subscription, or whether plans are
              misconfigured.
            </p>
          )}
          {introTrialStats.enabled && introTrialStats.trialCount > 0 && (
            <div className="mt-3 rounded bg-violet-50 px-3 py-2 text-sm">
              <p className="font-semibold text-violet-800">
                $1 intro trial subscribers: {fmt(introTrialStats.trialCount)}
              </p>
              <p className="mt-0.5 text-violet-700">
                These subscribers are in their $
                {introTrialStats.introPriceUsd} first month (trial). The MRR
                above counts them at ${introTrialStats.regularPriceUsd}/mo.
                Their actual current-month revenue is $
                {introTrialStats.introPriceUsd}/mo each, so the effective MRR
                is{" "}
                {money(mrr - introTrialStats.mrrAdjustment, {
                  fractionDigits: 2,
                })}{" "}
                until they roll over to the regular ${introTrialStats.regularPriceUsd}/mo rate.
              </p>
            </div>
          )}
          {introTrialStats.enabled && introTrialStats.trialCount === 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              $1 intro offer is active. No subscribers are currently in
              the trial month.
            </p>
          )}
        </CardContent>
      </Card>

      {/* ── 2. Stranded subscribers / missing plans ────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="size-4 text-amber-500" />
            Paid Time Without Active Subscription
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Def>
            Members whose plan_expiry is in the future but who have no active
            (un-cancelled) subscription in member_plan. Their renewal would be
            worth the monthly equivalent shown.
          </Def>
          {stranded.stranded.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No stranded subscribers found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="py-1 pr-3">Member ID</th>
                    <th className="py-1 pr-3">Plan</th>
                    <th className="py-1 pr-3">Expires</th>
                    <th className="py-1 text-right">Monthly value</th>
                  </tr>
                </thead>
                <tbody>
                  {stranded.stranded.map((s) => (
                    <tr key={s.memberId} className="border-b last:border-0">
                      <td className="py-1 pr-3 tabular-nums">{s.memberId}</td>
                      <td className="py-1 pr-3">{s.planName}</td>
                      <td className="py-1 pr-3 tabular-nums">
                        {s.planExpiry.toISOString().slice(0, 10)}
                      </td>
                      <td className="py-1 text-right tabular-nums">
                        {money(s.monthlyValue, { fractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {stranded.missingPlanRefs.length > 0 && (
            <div className="rounded bg-rose-50 px-3 py-2 text-sm">
              <p className="font-semibold text-rose-800">
                ⚠ Active subscriptions referencing missing plans
              </p>
              <Def>
                An active member_plan row points at a plan_id that does not
                exist in the plans table.
              </Def>
              <ul className="mt-1 space-y-0.5 text-rose-700">
                {stranded.missingPlanRefs.map((m, i) => (
                  <li key={i}>
                    Member #{m.memberId} — agreement {m.agreementId} → Plan #
                    {m.referencedPlanId} (not found)
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── 3. PayPal cross-check ──────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <CreditCard className="size-4 text-blue-600" />
            PayPal Live Subscription Cross-check
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Def>
            Read-only GET of each active agreement from both url_plan (per-brand,
            VNOC-excluded) and member_plan (account-level), de-duplicated by
            agreement id (url_plan wins), admin/test excluded. Only runs when
            PAYPAL_MODE is &quot;live&quot;.
          </Def>
          {paypalCross.available ? (
            <div className="mt-2 space-y-3">
              <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                <Metric
                  label="ACTIVE on PayPal (total)"
                  value={fmt(paypalCross.activeCount)}
                />
                <Metric
                  label="Monthly sum (normalised)"
                  value={money(paypalCross.activeSum, { fractionDigits: 2 })}
                />
              </div>
              <div className="rounded bg-muted/50 px-3 py-2 text-sm">
                <p className="text-xs font-medium text-muted-foreground">
                  Breakdown by source (for comparison with MRR):
                </p>
                <div className="mt-1 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
                  <Metric
                    label="url_plan"
                    value={fmt(paypalCross.fromUrlPlan.count)}
                  />
                  <Metric
                    label="url_plan sum"
                    value={money(paypalCross.fromUrlPlan.sum, {
                      fractionDigits: 2,
                    })}
                  />
                  <Metric
                    label="member_plan"
                    value={fmt(paypalCross.fromMemberPlan.count)}
                  />
                  <Metric
                    label="member_plan sum"
                    value={money(paypalCross.fromMemberPlan.sum, {
                      fractionDigits: 2,
                    })}
                  />
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-2 rounded bg-muted px-3 py-1.5 text-sm text-muted-foreground">
              Not checked -- {paypalCross.reason}
            </p>
          )}
        </CardContent>
      </Card>

      {/* ── 4. Checkout health ─────────────────────────────── */}
      {checkout.map((w) => (
        <Card key={w.sinceDays}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShoppingCart className="size-4 text-indigo-600" />
              Checkout — {w.label}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Def>
              Counts from billing_checkout_attempts grouped by terminal status.
              &quot;Started&quot; = all attempts created. Statuses are
              DB-stored: activated, cancelled, abandoned, failed.
            </Def>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3 lg:grid-cols-5">
              <Metric label="Started" value={fmt(w.totals.started)} />
              <Metric label="Activated" value={fmt(w.totals.activated)} />
              <Metric label="Abandoned" value={fmt(w.totals.abandoned)} />
              <Metric label="Cancelled" value={fmt(w.totals.cancelled)} />
              <Metric
                label="Failed"
                value={fmt(w.totals.failed)}
                warn={w.totals.failed > 0}
              />
            </div>
            {w.byPlan.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                      <th className="py-1 pr-3">Plan</th>
                      <th className="py-1 pr-3 text-right">Price</th>
                      <th className="py-1 pr-3 text-right">Started</th>
                      <th className="py-1 pr-3 text-right">Activated</th>
                      <th className="py-1 pr-3 text-right">Abandoned</th>
                      <th className="py-1 pr-3 text-right">Cancelled</th>
                      <th className="py-1 text-right">Failed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {w.byPlan.map((p) => (
                      <tr
                        key={p.planId}
                        className="border-b last:border-0"
                      >
                        <td className="py-1 pr-3">
                          {p.planName} (#{p.planId})
                        </td>
                        <td className="py-1 pr-3 text-right tabular-nums">
                          {money(p.planPrice)}
                        </td>
                        <td className="py-1 pr-3 text-right tabular-nums">
                          {fmt(p.started)}
                        </td>
                        <td className="py-1 pr-3 text-right tabular-nums">
                          {fmt(p.activated)}
                        </td>
                        <td className="py-1 pr-3 text-right tabular-nums">
                          {fmt(p.abandoned)}
                        </td>
                        <td className="py-1 pr-3 text-right tabular-nums">
                          {fmt(p.cancelled)}
                        </td>
                        <td className="py-1 text-right tabular-nums">
                          {fmt(p.failed)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {w.lastPaymentDate && (
              <p className="text-xs text-muted-foreground">
                Last captured payment:{" "}
                {new Date(w.lastPaymentDate).toLocaleDateString("en-US", {
                  timeZone: "America/Vancouver",
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </p>
            )}
            {w.totals.started > 0 && w.totals.activated === 0 && (
              <p className="rounded bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-800">
                ⚠ No checkouts converted to a live paid brand in this window.
              </p>
            )}
          </CardContent>
        </Card>
      ))}

      {/* ── 5. Webhook health ──────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Webhook className="size-4 text-teal-600" />
            PayPal Webhook Notices — Last 30 Days
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Def>
            Counts from billing_paypal_webhook_events by verification_status.
            &quot;Accepted&quot; = verified, &quot;Rejected&quot; = failed
            signature/security check.
          </Def>
          <div className="grid grid-cols-3 gap-x-6">
            <Metric label="Accepted" value={fmt(webhooks.accepted)} />
            <Metric
              label="Rejected"
              value={fmt(webhooks.rejected)}
              warn={webhooks.rejected > 0}
            />
            <Metric label="Pending" value={fmt(webhooks.pending)} />
          </div>

          {webhooks.byType.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="py-1 pr-3">Event type</th>
                    <th className="py-1 pr-3">Verification</th>
                    <th className="py-1 text-right">Count</th>
                  </tr>
                </thead>
                <tbody>
                  {webhooks.byType.map((r, i) => (
                    <tr key={i} className="border-b last:border-0">
                      <td className="py-1 pr-3 font-mono text-xs">
                        {r.eventType}
                      </td>
                      <td className="py-1 pr-3">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                            r.status === "verified"
                              ? "bg-emerald-50 text-emerald-700"
                              : r.status === "rejected"
                                ? "bg-rose-50 text-rose-700"
                                : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-1 text-right tabular-nums">
                        {fmt(r.count)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {webhooks.unacceptedPaymentCompleted.length > 0 && (
            <div className="rounded bg-rose-50 px-3 py-2 text-sm">
              <p className="font-semibold text-rose-800">
                ⚠ Rejected payment-completed with no accepted copy
              </p>
              <Def>
                A PAYMENT.SALE.COMPLETED webhook was rejected on security check
                and no verified copy of the same resource exists.
              </Def>
              <ul className="mt-1 space-y-0.5 text-rose-700">
                {webhooks.unacceptedPaymentCompleted.map((w) => (
                  <li key={w.id}>
                    #{w.id} — {w.eventType} — resource{" "}
                    {w.resourceId ?? "(none)"} —{" "}
                    {w.receivedAt.toISOString().slice(0, 10)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── 6. Unpaid brand owners ─────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4 text-violet-600" />
            Unpaid Brand Owners
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Def>
            Owners of at least one non-VNOC brand where plan_expiry is in the
            past or null, and no completed payment exists for that brand.
            Matches scripts/winback-unpaid-brands.ts definition.
          </Def>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
            <Metric label="Owners (all)" value={fmt(unpaid.ownerCount)} />
            <Metric label="Brands (all)" value={fmt(unpaid.brandCount)} />
            <Metric
              label="Signed up last 30d"
              value={fmt(unpaid.ownersLast30d)}
            />
            <Metric
              label="Signed up last 90d"
              value={fmt(unpaid.ownersLast90d)}
            />
          </div>

          <div className="rounded bg-muted/50 px-3 py-2 text-sm">
            <p className="font-medium">
              Excluding outliers (owner with &gt;{fmt(unpaid.outlierThreshold)}{" "}
              unpaid brands):
            </p>
            {unpaid.outlierOwnerCount > 0 ? (
              <p className="text-xs text-muted-foreground">
                {fmt(unpaid.outlierOwnerCount)} outlier owner(s) with{" "}
                {fmt(unpaid.outlierBrandCount)} brands excluded.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                No outlier accounts detected.
              </p>
            )}
            <div className="mt-1 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
              <Metric
                label="Owners"
                value={fmt(unpaid.excludingOutliers.ownerCount)}
              />
              <Metric
                label="Brands"
                value={fmt(unpaid.excludingOutliers.brandCount)}
              />
              <Metric
                label="Last 30d"
                value={fmt(unpaid.excludingOutliers.ownersLast30d)}
              />
              <Metric
                label="Last 90d"
                value={fmt(unpaid.excludingOutliers.ownersLast90d)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── 7. Orphan payments ─────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <FileQuestion className="size-4 text-orange-600" />
            Orphan / Unlinked Payments
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Def>
            member_payment rows with no url_id (not linked to a brand), positive
            amount, and whose transaction_id does not match any url_plan. Read-only. Matches scripts/orphan-payments.ts definition.
          </Def>
          <div className="mt-2 grid grid-cols-2 gap-x-6">
            <Metric label="Count" value={fmt(orphans.count)} />
            <Metric
              label="Total"
              value={money(orphans.totalUsd, { fractionDigits: 2 })}
            />
          </div>
        </CardContent>
      </Card>

      {/* ── 8. Subscribers by plan ─────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Crown className="size-4 text-amber-500" />
            Paying Subscribers by Plan
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Def>
            Members with plan_id &gt; 0 and plan_expiry in the future,
            admin/test accounts excluded. Count per plan — no PII.
          </Def>
          <Metric
            label="Total paying subscribers"
            value={fmt(totalSubscribers)}
          />
          {subscribersByPlan.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No paying subscribers found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="py-1 pr-3">Plan</th>
                    <th className="py-1 pr-3">Period</th>
                    <th className="py-1 pr-3 text-right">Subscribers</th>
                    <th className="py-1 text-right">Monthly revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {subscribersByPlan.map((p) => (
                    <tr key={p.planId} className="border-b last:border-0">
                      <td className="py-1 pr-3">
                        {p.planName} (#{p.planId})
                      </td>
                      <td className="py-1 pr-3">{billingPeriodLabel(p.period)}</td>
                      <td className="py-1 pr-3 text-right tabular-nums">
                        {fmt(p.count)}
                      </td>
                      <td className="py-1 text-right tabular-nums">
                        {money(p.monthlyRevenue, { fractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── 9. Support replied / still waiting ─────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <LifeBuoy className="size-4 text-sky-600" />
            In-app Support Tickets (support_tickets, referrals site)
          </CardTitle>
        </CardHeader>
        <CardContent>
          {support.available ? (
            <>
              <Def>
                Counts from the support_tickets table for the referrals site.
                This is the in-app support inbox, not the AppChat queue.
              </Def>
              <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
                <Metric
                  label="Needs reply (waiting_on_staff)"
                  value={fmt(support.needsHuman)}
                  warn={support.needsHuman > 0}
                />
                <Metric
                  label="Open (default/AI)"
                  value={fmt(support.open)}
                />
                <Metric
                  label="Replied (waiting_on_contractor / resolved / closed)"
                  value={fmt(support.replied)}
                />
                <Metric label="Total tickets" value={fmt(support.total)} />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Support is not wired on this page -- {support.reason}
            </p>
          )}
        </CardContent>
      </Card>

      {/* ── 10. Notes ──────────────────────────────────────── */}
      <Card>
        <CardContent className="py-4">
          <p className="text-xs text-muted-foreground">
            This report is read-only and does not send emails, create PayPal
            plans, or modify any data. The &quot;one improvement&quot; call is
            intentionally omitted — use the data above to decide.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
