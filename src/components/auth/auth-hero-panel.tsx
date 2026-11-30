"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { SocialProofStats } from "@/lib/social-proof";
import { cn } from "@/lib/utils";

const LOGO_URL =
  "https://d1p6j71028fbjm.cloudfront.net/logos/logo-new-referral-1.png";

function formatInt(value: number) {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  }
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  return value.toLocaleString("en-US");
}

export type AuthHeroStats = SocialProofStats & {
  impressions?: number;
  participants?: number;
};

function useCountUp(target: number, durationMs = 1400) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target <= 0) {
      setValue(0);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - (1 - t) ** 3;
      setValue(Math.round(target * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);
  return value;
}

/**
 * Interactive FOMO panel for signup / signin.
 * Lead with impressions (millions) — never the weak ~20k share-row count.
 */
export function AuthHeroPanel({
  stats,
  variant = "signup",
}: {
  stats: AuthHeroStats;
  variant?: "signup" | "signin";
}) {
  const headline =
    variant === "signup"
      ? "Your competitors’ customers are already sharing."
      : "Welcome back to your growth engine.";

  const subline =
    variant === "signup"
      ? "Set up free in minutes. The network already runs millions of referral views — join them."
      : "Pick up right where you left off and keep the referrals rolling in.";

  const impressions = Math.max(0, stats.impressions ?? 0);
  const participants = Math.max(0, stats.participants ?? 0);
  const brands = Math.max(0, stats.brands);

  const animatedImpressions = useCountUp(impressions);
  const animatedBrands = useCountUp(brands);
  const animatedParticipants = useCountUp(participants);
  const animatedWeekly = useCountUp(Math.max(0, stats.weeklyCampaigns));

  const feedLines = [
    impressions > 0
      ? `${formatInt(impressions)} referral impressions across the network`
      : "Referral widgets are getting views across the network",
    brands > 0
      ? `${formatInt(brands)} brands already on Referrals.com`
      : "Website owners are launching referral programs",
    participants > 0
      ? `${formatInt(participants)} people sharing and inviting`
      : "Participants are inviting friends right now",
    stats.weeklyCampaigns > 0
      ? `${formatInt(stats.weeklyCampaigns)} campaigns launched this week`
      : "Fresh campaigns are going live this week",
    stats.recentSignups > 0
      ? `${formatInt(stats.recentSignups)} people joined in the last 30 minutes`
      : "New accounts are being created right now",
    "Setup is free — publish when you’re ready for $9/mo",
  ];

  const [feedIndex, setFeedIndex] = useState(0);
  const [pulse, setPulse] = useState(true);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setFeedIndex((i) => (i + 1) % feedLines.length);
      setPulse(true);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [feedLines.length]);

  useEffect(() => {
    if (!pulse) return;
    const t = window.setTimeout(() => setPulse(false), 600);
    return () => window.clearTimeout(t);
  }, [pulse, feedIndex]);

  return (
    <div className="relative hidden overflow-hidden bg-[#140e10] lg:flex lg:flex-col lg:justify-between lg:p-12">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_20%_0%,rgba(255,92,98,0.45),transparent_55%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_50%_40%_at_90%_90%,rgba(146,110,251,0.28),transparent_50%)]"
      />

      <div className="relative">
        <Link
          href="/"
          className="flex h-11 w-fit items-center rounded-xl bg-white px-4 py-2 shadow-sm transition hover:bg-white/95"
        >
          <Image
            src={LOGO_URL}
            alt="Referrals.com"
            width={132}
            height={42}
            unoptimized
            className="h-6 w-auto object-contain"
          />
        </Link>

        <p className="mt-8 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-300 opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
          </span>
          Live on the network
        </p>

        <h2
          className="mt-5 text-4xl font-bold leading-tight tracking-tight text-white xl:text-5xl"
          style={{ fontFamily: "var(--font-dosis), sans-serif" }}
        >
          {headline}
        </h2>
        <p className="mt-4 max-w-md text-base leading-relaxed text-white/75">
          {subline}
        </p>

        {/* Hero FOMO number — impressions only (the millions) */}
        {impressions > 0 ? (
          <div className="mt-8 rounded-2xl border border-white/15 bg-white/10 px-5 py-5 backdrop-blur">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/65">
              Network impressions
            </p>
            <p className="mt-1 text-5xl font-bold tabular-nums tracking-tight text-white xl:text-6xl">
              {formatInt(animatedImpressions)}
            </p>
            <p className="mt-1 text-sm text-white/70">
              Widget & campaign views tracked on Referrals.com
            </p>
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap gap-2 text-xs font-medium text-white/90">
          <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 backdrop-blur">
            Free to start
          </span>
          <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 backdrop-blur">
            No credit card
          </span>
          <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 backdrop-blur">
            $9/mo when you publish
          </span>
        </div>
      </div>

      <div className="relative mt-10 space-y-5">
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: "Brands", value: formatInt(animatedBrands) },
            { label: "Participants", value: formatInt(animatedParticipants) },
            { label: "This week", value: formatInt(animatedWeekly) },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-2xl border border-white/15 bg-white/10 px-3 py-3 backdrop-blur transition hover:bg-white/15"
            >
              <p className="text-[10px] font-semibold uppercase tracking-wide text-white/65">
                {s.label}
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-white sm:text-2xl">
                {s.value}
              </p>
            </div>
          ))}
        </div>

        <div
          key={feedIndex}
          className={cn(
            "flex items-start gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-3.5 backdrop-blur transition",
            pulse && "ring-1 ring-emerald-400/40",
          )}
        >
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-sm text-emerald-300">
            ●
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-white/55">
              Just now
            </p>
            <p className="mt-0.5 animate-[fadeUp_0.45s_ease-out_both] text-sm font-medium leading-snug text-white">
              {feedLines[feedIndex]}
            </p>
          </div>
        </div>

        {variant === "signup" && (
          <p className="text-center text-sm font-semibold text-white/90">
            Join before the next campaign wave — setup takes under 10 minutes.
          </p>
        )}
      </div>
    </div>
  );
}
