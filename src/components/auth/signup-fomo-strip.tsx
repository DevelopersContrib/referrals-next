"use client";

import { useEffect, useState } from "react";
import type { AuthHeroStats } from "@/components/auth/auth-hero-panel";

function formatInt(value: number) {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  }
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  return value.toLocaleString("en-US");
}

/** Compact live FOMO strip — lead with impressions (millions), never share-row count. */
export function SignupFomoStrip({ stats }: { stats: AuthHeroStats }) {
  const impressions = stats.impressions ?? 0;
  const lines = [
    impressions > 0
      ? `${formatInt(impressions)} impressions across the network`
      : "Referral programs are getting views right now",
    stats.weeklyCampaigns > 0
      ? `${formatInt(stats.weeklyCampaigns)} campaigns launched this week`
      : "New campaigns are going live this week",
    stats.recentSignups > 0
      ? `${formatInt(stats.recentSignups)} joined in the last 30 min`
      : "People are creating accounts right now",
    stats.brands > 0
      ? `${formatInt(stats.brands)} brands already growing with referrals`
      : "Brands are launching referral programs today",
  ];

  const [i, setI] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setI((n) => (n + 1) % lines.length), 3500);
    return () => window.clearInterval(t);
  }, [lines.length]);

  return (
    <div className="mb-6 w-full max-w-sm overflow-hidden rounded-xl border border-rose-200 bg-gradient-to-r from-rose-50 to-orange-50 px-3.5 py-2.5">
      <div className="flex items-center gap-2.5">
        <span className="relative flex size-2.5 shrink-0">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#D63A40] opacity-60" />
          <span className="relative inline-flex size-2.5 rounded-full bg-[#D63A40]" />
        </span>
        <p
          key={i}
          className="min-w-0 animate-[fadeUp_0.4s_ease-out_both] text-sm font-medium text-gray-800"
        >
          {lines[i]}
        </p>
      </div>
    </div>
  );
}
