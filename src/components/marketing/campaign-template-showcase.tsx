"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

type TemplateId = "social" | "invite" | "leaderboard" | "voting";

type Template = {
  id: TemplateId;
  title: string;
  blurb: string;
  accent: string;
  accentSoft: string;
};

const templates: Template[] = [
  {
    id: "social",
    title: "Social Rewards",
    blurb: "Reward a share on the channels your customers already use.",
    accent: "#FF5C62",
    accentSoft: "rgba(255,92,98,0.12)",
  },
  {
    id: "invite",
    title: "Invite for Perks",
    blurb: "Friends get a welcome perk; the inviter earns when they join.",
    accent: "#926efb",
    accentSoft: "rgba(146,110,251,0.12)",
  },
  {
    id: "leaderboard",
    title: "Leaderboards",
    blurb: "Turn top referrers into a friendly race your brand can feature.",
    accent: "#FF5C62",
    accentSoft: "rgba(255,92,98,0.12)",
  },
  {
    id: "voting",
    title: "Voting contests",
    blurb: "Fans vote, share, and bring more people into the conversation.",
    accent: "#926efb",
    accentSoft: "rgba(146,110,251,0.12)",
  },
];

function BrowserChrome({
  url,
  children,
}: {
  url: string;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-rose-100 bg-white shadow-xl shadow-rose-200/40 ring-1 ring-black/5">
      <div className="flex items-center gap-2 border-b border-gray-100 bg-gray-50/90 px-3 py-2">
        <div className="flex gap-1">
          <span className="size-2 rounded-full bg-red-400/80" />
          <span className="size-2 rounded-full bg-amber-400/80" />
          <span className="size-2 rounded-full bg-emerald-400/80" />
        </div>
        <span className="ml-1 truncate text-[10px] text-gray-500">{url}</span>
      </div>
      {children}
    </div>
  );
}

function SocialMockup({ accent }: { accent: string }) {
  return (
    <BrowserChrome url="yourbrand.com · share widget">
      <div className="bg-gradient-to-br from-rose-50/80 to-white p-5 sm:p-6">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
          Share & earn
        </p>
        <p className="mt-1 text-base font-bold text-gray-900">
          Share this week&apos;s drop, unlock $10 credit
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {["X / Twitter", "Facebook", "Email", "Copy link"].map((label, i) => (
            <span
              key={label}
              className="inline-flex animate-[fadeUp_0.45s_ease-out_both] items-center rounded-full border border-rose-100 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 shadow-sm"
              style={{ animationDelay: `${i * 80}ms`, borderColor: `${accent}33` }}
            >
              {label}
            </span>
          ))}
        </div>
        <div className="mt-5 rounded-xl border border-rose-100 bg-white p-3 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] text-gray-500">Your share link</p>
              <p className="font-mono text-xs text-gray-800">yourbrand.com/r/maya</p>
            </div>
            <span
              className="rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-white"
              style={{ backgroundColor: accent }}
            >
              Copied
            </span>
          </div>
        </div>
      </div>
    </BrowserChrome>
  );
}

function InviteMockup({ accent }: { accent: string }) {
  return (
    <BrowserChrome url="yourbrand.com/invite">
      <div className="grid gap-0 sm:grid-cols-[1.1fr_0.9fr]">
        <div className="bg-gradient-to-br from-violet-50/70 to-white p-5 sm:p-6">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
            Invite friends
          </p>
          <p className="mt-1 text-base font-bold text-gray-900">
            You get a free month when they join
          </p>
          <ul className="mt-4 space-y-2 text-sm text-gray-700">
            {[
              "Friend gets 20% off first order",
              "You earn when they complete signup",
              "Track every invite in one place",
            ].map((line, i) => (
              <li
                key={line}
                className="flex animate-[fadeUp_0.4s_ease-out_both] items-start gap-2"
                style={{ animationDelay: `${i * 90}ms` }}
              >
                <span
                  className="mt-1 size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: accent }}
                />
                {line}
              </li>
            ))}
          </ul>
        </div>
        <div className="border-t border-rose-100 bg-white p-5 sm:border-l sm:border-t-0 sm:p-6">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
            Invite card
          </p>
          <div
            className="mt-3 animate-[popIn_0.5s_ease-out_both] rounded-xl p-4 text-white shadow-lg"
            style={{
              background: `linear-gradient(135deg, ${accent}, #ff7a6f)`,
              animationDelay: "120ms",
            }}
          >
            <p className="text-xs text-white/80">From Maya</p>
            <p className="mt-1 text-sm font-bold leading-snug">
              Join me at Harbor Lane — get 20% off your first visit.
            </p>
            <span className="mt-3 inline-flex rounded-lg bg-white/20 px-3 py-1.5 text-[11px] font-semibold backdrop-blur">
              Accept invite →
            </span>
          </div>
        </div>
      </div>
    </BrowserChrome>
  );
}

function LeaderboardMockup({ accent }: { accent: string }) {
  const rows = [
    { name: "Alex R.", invites: 42, rank: 1 },
    { name: "Sam K.", invites: 31, rank: 2 },
    { name: "Jordan B.", invites: 28, rank: 3 },
    { name: "You", invites: 19, rank: 4 },
  ];
  return (
    <BrowserChrome url="yourbrand.com/leaderboard">
      <div className="bg-gradient-to-b from-rose-50/60 to-white p-5 sm:p-6">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
              This month
            </p>
            <p className="text-base font-bold text-gray-900">Top referrers</p>
          </div>
          <span
            className="rounded-full px-2.5 py-1 text-[10px] font-bold text-white"
            style={{ backgroundColor: accent }}
          >
            Live
          </span>
        </div>
        <ul className="mt-4 space-y-2">
          {rows.map((row, i) => (
            <li
              key={row.name}
              className={cn(
                "flex animate-[fadeUp_0.4s_ease-out_both] items-center justify-between rounded-xl border px-3 py-2.5",
                row.name === "You"
                  ? "border-violet-200 bg-violet-50/70 ring-1 ring-violet-200/60"
                  : "border-rose-100 bg-white",
              )}
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <div className="flex items-center gap-3">
                <span
                  className="flex size-7 items-center justify-center rounded-full text-xs font-bold text-white"
                  style={{ backgroundColor: row.rank === 1 ? accent : "#94a3b8" }}
                >
                  {row.rank}
                </span>
                <span className="text-sm font-semibold text-gray-900">{row.name}</span>
              </div>
              <span className="text-sm font-bold tabular-nums text-gray-800">
                {row.invites}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </BrowserChrome>
  );
}

function VotingMockup({ accent }: { accent: string }) {
  const options = [
    { label: "Summer tote", pct: 62 },
    { label: "City tote", pct: 38 },
  ];
  return (
    <BrowserChrome url="yourbrand.com/vote">
      <div className="bg-gradient-to-br from-violet-50/60 to-white p-5 sm:p-6">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
          Community vote
        </p>
        <p className="mt-1 text-base font-bold text-gray-900">
          Which bag should we make next?
        </p>
        <div className="mt-5 space-y-3">
          {options.map((opt, i) => (
            <div
              key={opt.label}
              className="animate-[fadeUp_0.4s_ease-out_both]"
              style={{ animationDelay: `${i * 100}ms` }}
            >
              <div className="mb-1 flex justify-between text-xs font-medium text-gray-700">
                <span>{opt.label}</span>
                <span className="tabular-nums">{opt.pct}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-out"
                  style={{
                    width: `${opt.pct}%`,
                    backgroundColor: i === 0 ? accent : "#cbd5e1",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-gray-600">
          Share to vote again — each friend unlocks one more ballot.
        </p>
      </div>
    </BrowserChrome>
  );
}

function Mockup({ id, accent }: { id: TemplateId; accent: string }) {
  switch (id) {
    case "social":
      return <SocialMockup accent={accent} />;
    case "invite":
      return <InviteMockup accent={accent} />;
    case "leaderboard":
      return <LeaderboardMockup accent={accent} />;
    case "voting":
      return <VotingMockup accent={accent} />;
  }
}

export function CampaignTemplateShowcase() {
  const [active, setActive] = useState(0);
  const current = templates[active];

  useEffect(() => {
    const id = window.setInterval(() => {
      setActive((prev) => (prev + 1) % templates.length);
    }, 5500);
    return () => window.clearInterval(id);
  }, []);

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-white to-rose-50/40 py-20">
      <div className="pointer-events-none absolute -left-20 top-10 h-56 w-56 rounded-full bg-[#FF5C62]/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-16 bottom-8 h-48 w-48 rounded-full bg-[#926efb]/10 blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <h2
            className="text-3xl font-bold text-gray-900 sm:text-4xl"
            style={{ fontFamily: "var(--font-dosis), sans-serif" }}
          >
            Pick a campaign that fits your business
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-gray-600">
            Every type is included when you publish. Start from a template — here&apos;s
            what customers actually see.
          </p>
        </div>

        <div className="mt-12 grid items-start gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-12">
          <div className="flex flex-col gap-2">
            {templates.map((t, i) => {
              const selected = i === active;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActive(i)}
                  className={cn(
                    "rounded-2xl border px-4 py-3.5 text-left transition-all duration-300",
                    selected
                      ? "border-transparent bg-white shadow-lg shadow-rose-100/80"
                      : "border-rose-100/80 bg-white/60 hover:border-rose-200 hover:bg-white",
                  )}
                  style={
                    selected
                      ? {
                          boxShadow: `0 12px 40px ${t.accentSoft}`,
                          outline: `2px solid ${t.accent}`,
                          outlineOffset: 0,
                        }
                      : undefined
                  }
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-gray-900 sm:text-base">
                      {t.title}
                    </p>
                    {selected && (
                      <span
                        className="hidden rounded-full px-2 py-0.5 text-[10px] font-bold text-white sm:inline"
                        style={{ backgroundColor: t.accent }}
                      >
                        Preview
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-gray-600">{t.blurb}</p>
                  {selected && (
                    <div className="mt-3 h-1 overflow-hidden rounded-full bg-rose-100">
                      <div
                        key={t.id}
                        className="h-full origin-left animate-[progress_5.5s_linear_forwards] rounded-full"
                        style={{ backgroundColor: t.accent }}
                      />
                    </div>
                  )}
                </button>
              );
            })}
            <Link
              href="/campaign-templates"
              className="mt-2 text-center text-sm font-semibold text-[#d63a40] underline-offset-4 hover:underline lg:text-left"
            >
              Browse all templates →
            </Link>
          </div>

          <div
            key={current.id}
            className="animate-[fadeUp_0.45s_ease-out_both]"
          >
            <Mockup id={current.id} accent={current.accent} />
          </div>
        </div>
      </div>

      <style>{`
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes popIn {
          from { opacity: 0; transform: scale(0.96) translateY(8px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes progress {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
      `}</style>
    </section>
  );
}
