import Link from "next/link";
import type {
  FooterActivity,
  FooterCampaignCard,
  FooterDomainCard,
  NetworkPulseStats,
} from "@/lib/footer-activity";
import { capitalizeDomain } from "@/lib/footer-activity";
import { forPublicShareClickDisplay } from "@/lib/public-engagement-display";
import { cn } from "@/lib/utils";

function formatInt(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  return n.toLocaleString("en-US");
}

const RANK_STYLES = [
  "bg-amber-400 text-amber-950",
  "bg-slate-300 text-slate-800",
  "bg-orange-400/90 text-orange-950",
  "bg-rose-100 text-rose-800",
] as const;

function StatCard({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint: string;
  accent: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-rose-100/80 bg-white px-4 py-3.5 shadow-sm">
      <div
        className="pointer-events-none absolute -right-4 -top-4 size-16 rounded-full opacity-50 blur-2xl"
        style={{ backgroundColor: accent }}
      />
      <p className="relative text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
        {label}
      </p>
      <p className="relative mt-1 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
        {value}
      </p>
      <p className="relative mt-0.5 text-[11px] text-slate-500">{hint}</p>
    </div>
  );
}

function CampaignCard({ c }: { c: FooterCampaignCard }) {
  const rankStyle = RANK_STYLES[Math.min(c.rank, 4) - 1] ?? RANK_STYLES[3];
  const stats = [
    { label: "Clicks", value: formatInt(forPublicShareClickDisplay(c.clicks)) },
    { label: "Sharers", value: formatInt(c.sharers) },
    { label: "Participants", value: formatInt(c.participants) },
    { label: "Views", value: formatInt(c.impressions) },
  ];

  return (
    <a
      href={c.href}
      target="_blank"
      rel="noopener noreferrer"
      className="group relative flex min-w-0 flex-col overflow-hidden rounded-3xl border border-rose-100 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:border-[#FF5C62]/35 hover:shadow-xl hover:shadow-rose-100/80 sm:p-6"
    >
      <div className="pointer-events-none absolute -right-6 -top-6 size-24 rounded-full bg-[#FF5C62]/10 blur-2xl transition group-hover:bg-[#FF5C62]/20" />

      <div className="relative flex items-start gap-3">
        <span
          className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${rankStyle}`}
        >
          {c.rank}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold leading-snug tracking-tight text-slate-900 group-hover:text-[#D63A40] sm:text-xl">
            {c.name}
          </p>
          <p className="mt-1 truncate text-sm text-slate-500">
            {capitalizeDomain(c.domain)}
          </p>
        </div>
      </div>

      <div className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-rose-50 bg-rose-50/40 px-3 py-2.5"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              {s.label}
            </p>
            <p className="mt-0.5 text-base font-bold tabular-nums text-slate-900 sm:text-lg">
              {s.value}
            </p>
          </div>
        ))}
      </div>
    </a>
  );
}

function BrandList({
  domains,
  loading,
}: {
  domains: FooterDomainCard[];
  loading: boolean;
}) {
  if (loading) {
    return (
      <ul className="space-y-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <li
            key={i}
            className="h-5 animate-pulse rounded bg-rose-50/80"
            style={{ width: `${60 + (i % 4) * 8}%` }}
          />
        ))}
      </ul>
    );
  }

  if (!domains.length) {
    return (
      <p className="text-sm text-slate-500">Brands will show up here as they join.</p>
    );
  }

  return (
    <ul className="space-y-1.5">
      {domains.map((d) => (
        <li key={String(d.id)}>
          <a
            href={d.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex text-sm font-medium text-slate-700 underline-offset-2 transition hover:text-[#D63A40] hover:underline"
          >
            {capitalizeDomain(d.domain)}
          </a>
        </li>
      ))}
    </ul>
  );
}

function pulseStats(stats: NetworkPulseStats) {
  return [
    {
      label: "Impressions",
      value: formatInt(stats.impressions),
      hint: "Widget & page views",
      accent: "rgba(255,92,98,0.45)",
    },
    {
      label: "Shares",
      value: formatInt(forPublicShareClickDisplay(stats.shares)),
      hint: "Share links created",
      accent: "rgba(56,189,248,0.4)",
    },
    {
      label: "Clicks",
      value: formatInt(forPublicShareClickDisplay(stats.clicks)),
      hint: "On referral links",
      accent: "rgba(251,191,36,0.45)",
    },
    {
      label: "Brands",
      value: formatInt(stats.brands),
      hint: "On the network",
      accent: "rgba(146,110,251,0.45)",
    },
    {
      label: "Participants",
      value: formatInt(stats.participants),
      hint: "People in programs",
      accent: "rgba(52,211,153,0.4)",
    },
    {
      label: "Campaigns",
      value: formatInt(stats.campaigns),
      hint: "Programs launched",
      accent: "rgba(244,114,182,0.4)",
    },
  ] as const;
}

type NetworkPulseBandProps = {
  data: FooterActivity | null;
  /** Homepage uses a light band; footer keeps its own chrome. */
  variant?: "light" | "embedded";
  loading?: boolean;
};

/** Social-proof strip: platform totals, top campaigns, brand list. */
export function NetworkPulseBand({
  data,
  variant = "light",
  loading = false,
}: NetworkPulseBandProps) {
  const stats = data?.stats;
  const campaigns = data?.campaigns ?? [];
  const newDomains = data?.newDomains ?? [];
  const light = variant === "light";

  return (
    <section
      className={cn(
        light &&
          "relative overflow-hidden border-y border-rose-100/80 bg-gradient-to-b from-white via-rose-50/30 to-white py-14 sm:py-16",
      )}
    >
      {light && (
        <>
          <div className="pointer-events-none absolute -left-16 top-0 h-40 w-40 rounded-full bg-[#FF5C62]/10 blur-3xl" />
          <div className="pointer-events-none absolute -right-12 bottom-0 h-36 w-36 rounded-full bg-[#926efb]/10 blur-3xl" />
        </>
      )}

      <div className={cn(light && "relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8")}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D63A40]">
              Live network
            </p>
            <h2
              className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl"
              style={{ fontFamily: "var(--font-dosis), sans-serif" }}
            >
              Proof that word of mouth scales
            </h2>
            <p className="mt-1.5 max-w-xl text-sm text-slate-600">
              Real totals from the Referrals.com network — impressions, brands,
              and the campaigns leading on tracked clicks.
            </p>
          </div>
          <Link
            href="/signup?ref=network-pulse"
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#D63A40] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-rose-200/50 transition hover:bg-[#B83239]"
          >
            Add your brand free
          </Link>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {loading || !stats
            ? Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[5.5rem] animate-pulse rounded-2xl border border-rose-100 bg-rose-50/40"
                />
              ))
            : pulseStats(stats).map((s) => (
                <StatCard key={s.label} {...s} />
              ))}
        </div>

        <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_220px] lg:gap-12">
          <div>
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-800">
                Top campaigns
              </h3>
              <span className="text-[11px] text-slate-500">By referral clicks</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {loading
                ? Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-44 animate-pulse rounded-3xl border border-rose-100 bg-rose-50/40"
                    />
                  ))
                : campaigns.length
                  ? campaigns.map((c) => <CampaignCard key={c.id} c={c} />)
                  : (
                    <p className="col-span-full rounded-2xl border border-dashed border-rose-200 px-4 py-6 text-center text-sm text-slate-500">
                      Rankings appear as campaigns earn clicks.
                    </p>
                  )}
            </div>
          </div>

          <div>
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-800">
                Brands on the network
              </h3>
            </div>
            <BrandList domains={newDomains} loading={loading} />
            {stats ? (
              <p className="mt-4 text-[11px] text-slate-500">
                {formatInt(stats.brands)} brands ·{" "}
                {formatInt(stats.newDomainsWeek)} new this week
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
