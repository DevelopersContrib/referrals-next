import Link from "next/link";
import { getTractionReport, funnelPct } from "@/lib/traction-report";
import { fmtNumber as fmt, fmtMoney as money } from "@/lib/admin-format";
import { isCompletedPaymentStatus } from "@/lib/traction-windows";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Clock } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { title: "Traction" };

const MONTH_OPTIONS = [1, 2, 3, 6] as const;

type Props = { searchParams: Promise<{ months?: string }> };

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

function parseMonths(raw: string | undefined): number {
  const n = Number(raw);
  return MONTH_OPTIONS.includes(n as (typeof MONTH_OPTIONS)[number]) ? n : 2;
}

function dayRange(sinceIso: string, untilIso: string) {
  const since = sinceIso.slice(0, 10);
  const untilEx = new Date(untilIso);
  untilEx.setUTCDate(untilEx.getUTCDate() - 1);
  return `${since} → ${untilEx.toISOString().slice(0, 10)}`;
}

export default async function TractionPage({ searchParams }: Props) {
  const { months: monthsParam } = await searchParams;
  const months = parseMonths(monthsParam);
  const report = await getTractionReport({ months });
  const { totals, funnel } = report;
  const range = dayRange(report.since, report.until);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Traction</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <Clock className="mr-1 inline size-3.5" />
            As of {asOf()} (America/Vancouver). Window {range}.{" "}
            {fmt(report.excludedMembers)} admin/test accounts excluded.
          </p>
        </div>
        <div className="flex gap-2 text-sm">
          {MONTH_OPTIONS.map((m) => (
            <Link
              key={m}
              href={m === 2 ? "/admin/traction" : `/admin/traction?months=${m}`}
              className={`rounded-md border px-3 py-1.5 ${
                m === months
                  ? "border-foreground bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              {m} mo
            </Link>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        {[
          { label: "New members", value: fmt(totals.members) },
          { label: "Non-VNOC brands", value: fmt(totals.brands) },
          {
            label: "Customer widget signups",
            value: fmt(totals.customerParticipants),
            warn: totals.customerParticipants < 50 && totals.allParticipants > 1000,
          },
          {
            label: "Current MRR",
            value: money(report.mrr, { fractionDigits: 2 }),
            warn: report.mrr === 0,
          },
        ].map((s) => (
          <Card key={s.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {s.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p
                className={`text-3xl font-bold tabular-nums ${
                  s.warn ? "text-rose-600" : ""
                }`}
              >
                {s.value}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
      <Def>
        Customer widget signups count campaign_participants on campaigns whose
        owner is not an admin or test account. The headline participant number
        on the admin dashboard includes VNOC inventory.
      </Def>

      {totals.allParticipants > totals.customerParticipants * 10 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">
            {fmt(totals.allParticipants)} widget rows vs{" "}
            {fmt(totals.customerParticipants)} on customer campaigns (
            {fmt(totals.allParticipantEmails)} unique emails overall).
          </p>
          <p className="mt-1">
            The large number is VNOC / internal inventory, not product-market
            traction. Use the customer column below.
          </p>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>By month</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Period</TableHead>
                <TableHead className="text-right">Members</TableHead>
                <TableHead className="text-right">Verified</TableHead>
                <TableHead className="text-right">Brands</TableHead>
                <TableHead className="text-right">Campaigns</TableHead>
                <TableHead className="text-right">Public</TableHead>
                <TableHead className="text-right">Customer widgets</TableHead>
                <TableHead className="text-right">All widget rows</TableHead>
                <TableHead className="text-right">Completed pay</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.slices.map((s) => (
                <TableRow key={s.start}>
                  <TableCell>{s.label}</TableCell>
                  <TableCell className="text-right">{fmt(s.members)}</TableCell>
                  <TableCell className="text-right">{fmt(s.verified)}</TableCell>
                  <TableCell className="text-right">{fmt(s.brands)}</TableCell>
                  <TableCell className="text-right">{fmt(s.campaigns)}</TableCell>
                  <TableCell className="text-right">
                    {fmt(s.publicCampaigns)}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {fmt(s.customerParticipants)}
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {fmt(s.allParticipants)}
                  </TableCell>
                  <TableCell className="text-right">
                    {s.payCompleted
                      ? `${fmt(s.payCompleted)} · ${money(s.payAmount, { fractionDigits: 0 })}`
                      : "0"}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="font-medium">
                <TableCell>Window</TableCell>
                <TableCell className="text-right">{fmt(totals.members)}</TableCell>
                <TableCell className="text-right">{fmt(totals.verified)}</TableCell>
                <TableCell className="text-right">{fmt(totals.brands)}</TableCell>
                <TableCell className="text-right">{fmt(totals.campaigns)}</TableCell>
                <TableCell className="text-right">
                  {fmt(totals.publicCampaigns)}
                </TableCell>
                <TableCell className="text-right">
                  {fmt(totals.customerParticipants)}
                </TableCell>
                <TableCell className="text-right text-muted-foreground">
                  {fmt(totals.allParticipants)}
                </TableCell>
                <TableCell className="text-right">
                  {totals.payCompleted
                    ? `${fmt(totals.payCompleted)} · ${money(totals.payAmount, { fractionDigits: 0 })}`
                    : "0"}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <Def>
            Brands are non-VNOC. Campaigns exclude sample. Completed pay is
            member_payment.status = completed only — not Active/Cancelled
            legacy stamps.
          </Def>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>New members by week</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Week of</TableHead>
                <TableHead className="text-right">Members</TableHead>
                <TableHead className="text-right">Verified</TableHead>
                <TableHead className="text-right">Verify rate</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.weekly.map((w) => (
                <TableRow key={w.weekStart}>
                  <TableCell>{w.weekStart}</TableCell>
                  <TableCell className="text-right">{fmt(w.members)}</TableCell>
                  <TableCell className="text-right">{fmt(w.verified)}</TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {funnelPct(w.verified, w.members)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Signup funnel (new members in window)</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Stage</TableHead>
                  <TableHead className="text-right">People</TableHead>
                  <TableHead className="text-right">Of signups</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(
                  [
                    ["Signed up", funnel.signedUp],
                    ["Logged in at least once", funnel.loggedIn],
                    ["Email verified", funnel.verified],
                    ["Created a brand", funnel.withBrand],
                    ["Created a campaign", funnel.withCampaign],
                    ["Completed checkout", funnel.paidCompleted],
                  ] as const
                ).map(([label, n]) => (
                  <TableRow key={label}>
                    <TableCell>{label}</TableCell>
                    <TableCell className="text-right">{fmt(n)}</TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {funnelPct(n, funnel.signedUp)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Def>
              Brand and campaign counts are among members who signed up in this
              window, not everyone who added a brand. {fmt(report.uniqueBrandCreators)}{" "}
              unique members added a non-VNOC brand (including older accounts).{" "}
              {fmt(report.vnocBrandsAdded)} VNOC-tagged brands were also added.
            </Def>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>How they signed up</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Members</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.signupSource.map((s) => (
                  <TableRow key={s.source}>
                    <TableCell className="capitalize">{s.source}</TableCell>
                    <TableCell className="text-right">{fmt(s.n)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Customer campaigns (admin owners excluded)</CardTitle>
        </CardHeader>
        <CardContent>
          {report.customerCampaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No widget signups on customer-owned campaigns in this window.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Brand</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead className="text-right">Signups</TableHead>
                  <TableHead className="text-right">Unique emails</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.customerCampaigns.map((c) => (
                  <TableRow key={`${c.owner}-${c.name}-${c.domain}`}>
                    <TableCell>{c.name}</TableCell>
                    <TableCell>{c.domain ?? "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{c.owner}</TableCell>
                    <TableCell className="text-right">{fmt(c.n)}</TableCell>
                    <TableCell className="text-right">{fmt(c.emails)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <Def>
            Referred (invited_by) on those rows: {fmt(totals.referred)}. Shares{" "}
            {fmt(totals.shares)} · clicks {fmt(totals.clicks)} · rewards{" "}
            {fmt(totals.rewards)} are platform-wide in the window (mostly inventory).
          </Def>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Where the widget rows actually went</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Brand</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead className="text-right">Rows</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.inventoryCampaigns.map((c) => (
                <TableRow key={`${c.owner}-${c.domain}`}>
                  <TableCell>{c.domain ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{c.owner}</TableCell>
                  <TableCell className="text-right">{fmt(c.n)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Def>
            Admin-owned or VNOC-tagged campaigns. Same people often land on many
            “$5 in tokens” network campaigns.
          </Def>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Payments in window</CardTitle>
        </CardHeader>
        <CardContent>
          {report.payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payment rows in this window.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.payments.map((p) => (
                  <TableRow key={`${p.at}-${p.email}-${p.status}`}>
                    <TableCell>
                      {new Date(p.at).toLocaleString("en-US", {
                        timeZone: "America/Vancouver",
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </TableCell>
                    <TableCell>{p.email}</TableCell>
                    <TableCell className="text-right">
                      {money(p.amount, { fractionDigits: 0 })}
                    </TableCell>
                    <TableCell
                      className={
                        isCompletedPaymentStatus(p.status)
                          ? ""
                          : "text-muted-foreground"
                      }
                    >
                      {p.status || "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <Def>
            Current MRR is a live snapshot from activated PayPal agreements, not
            a sum of these rows. See{" "}
            <Link href="/admin/monetization-report" className="underline">
              Monetization Report
            </Link>{" "}
            for checkout and webhook health.
          </Def>
        </CardContent>
      </Card>
    </div>
  );
}
