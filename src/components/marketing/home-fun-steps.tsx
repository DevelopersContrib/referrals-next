"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

const STORY = [
  {
    id: "pick",
    label: "Pick",
    title: "Choose how people share",
    body: "Social rewards, invite-for-perks, a leaderboard, or a vote — set the reward once.",
    accent: "#FF5C62",
  },
  {
    id: "paste",
    label: "Paste",
    title: "Put it on your site",
    body: "One script tag, a share link, or the API. Customers see your brand — not ours.",
    accent: "#926efb",
  },
  {
    id: "grow",
    label: "Grow",
    title: "Watch referrals come in",
    body: "Invites, clicks, and signups in one place. Publish for $9/mo when you’re ready.",
    accent: "#D63A40",
  },
] as const;

function StagePick() {
  return (
    <div className="flex h-full flex-col justify-between gap-4">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-400">
          Campaign builder
        </p>
        <p className="mt-1 text-xl font-bold text-gray-900 sm:text-2xl">
          What should friends unlock?
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {[
          { t: "Social share", d: "+$10 credit", on: true },
          { t: "Invite a friend", d: "20% off", on: false },
          { t: "Leaderboard", d: "Top 10 win", on: false },
          { t: "Vote & share", d: "Extra ballot", on: false },
        ].map((card, i) => (
          <div
            key={card.t}
            className={cn(
              "rounded-2xl border p-3.5 transition-all duration-500",
              card.on
                ? "border-[#FF5C62] bg-gradient-to-br from-[#FF5C62] to-[#ff7a6f] text-white shadow-lg shadow-rose-200/60 scale-[1.02]"
                : "border-rose-100 bg-white text-gray-800",
            )}
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <p className="text-sm font-semibold">{card.t}</p>
            <p
              className={cn(
                "mt-0.5 text-xs",
                card.on ? "text-white/85" : "text-gray-500",
              )}
            >
              {card.d}
            </p>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between rounded-xl border border-rose-100 bg-rose-50/60 px-3 py-2 text-xs text-gray-600">
        <span>Reward fires on signup</span>
        <span className="font-semibold text-[#D63A40]">Selected →</span>
      </div>
    </div>
  );
}

function StagePaste() {
  return (
    <div className="flex h-full flex-col gap-4">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-400">
          On your page
        </p>
        <p className="mt-1 text-xl font-bold text-gray-900 sm:text-2xl">
          Drop it in. Done.
        </p>
      </div>
      <div className="grid flex-1 gap-3 sm:grid-cols-[1fr_0.9fr]">
        <div className="overflow-hidden rounded-2xl border border-violet-100 bg-[#0f0c14] shadow-inner">
          <div className="border-b border-white/10 px-3 py-2 font-mono text-[10px] text-white/40">
            index.html
          </div>
          <pre className="p-3 font-mono text-[11px] leading-relaxed text-emerald-300/90">
            <code>{`<script
  src="https://www.referrals.com/widget.js"
  data-campaign="612"
></script>`}</code>
          </pre>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-violet-100 bg-gradient-to-br from-violet-50 to-white p-3">
          <div className="h-2 w-1/2 rounded bg-gray-200" />
          <div className="mt-2 h-1.5 w-full rounded bg-gray-100" />
          <div className="mt-1 h-1.5 w-4/5 rounded bg-gray-100" />
          <div className="absolute bottom-3 right-3 animate-[floaty_2.4s_ease-in-out_infinite] rounded-xl border border-violet-200 bg-white p-3 shadow-xl shadow-violet-200/50">
            <p className="text-[10px] font-bold text-gray-900">Invite friends</p>
            <p className="text-[9px] text-gray-500">Earn $10 when they join</p>
            <span className="mt-2 inline-flex rounded-md bg-[#926efb] px-2 py-1 text-[9px] font-bold text-white">
              Share link
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function StageGrow() {
  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-400">
            Live dashboard
          </p>
          <p className="mt-1 text-xl font-bold text-gray-900 sm:text-2xl">
            Referrals, rolling in
          </p>
        </div>
        <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-600">
          ● Live
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[
          { l: "Invites", v: "128", c: "from-rose-50 to-white" },
          { l: "Clicks", v: "891", c: "from-violet-50 to-white" },
          { l: "Signups", v: "34", c: "from-orange-50 to-white" },
        ].map((s, i) => (
          <div
            key={s.l}
            className={cn(
              "rounded-2xl border border-rose-100 bg-gradient-to-b p-3 text-center",
              s.c,
            )}
            style={{
              animation: `popIn 0.45s ease-out ${i * 0.08}s both`,
            }}
          >
            <p className="text-[10px] font-medium text-gray-500">{s.l}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">
              {s.v}
            </p>
          </div>
        ))}
      </div>
      <div className="flex-1 rounded-2xl border border-rose-100 bg-white p-3">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
          Just now
        </p>
        <ul className="mt-2 space-y-2">
          {[
            "Maya shared → 3 opens",
            "Jordan’s friend signed up",
            "Reward queued: $10 credit",
          ].map((line, i) => (
            <li
              key={line}
              className="flex items-center gap-2 rounded-lg bg-rose-50/70 px-2.5 py-2 text-xs text-gray-700"
              style={{ animation: `slideIn 0.4s ease-out ${0.15 + i * 0.12}s both` }}
            >
              <span className="size-1.5 shrink-0 rounded-full bg-[#FF5C62]" />
              {line}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function HomeFunSteps() {
  const [step, setStep] = useState(0);
  const current = STORY[step];

  useEffect(() => {
    const id = window.setInterval(() => {
      setStep((s) => (s + 1) % STORY.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, []);

  return (
    <section className="relative overflow-hidden border-y border-rose-100/70 bg-[#fffaf9] py-16 sm:py-22">
      <div className="pointer-events-none absolute -left-24 top-10 h-72 w-72 rounded-full bg-[#FF5C62]/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 bottom-0 h-64 w-64 rounded-full bg-[#926efb]/12 blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D63A40]">
            From zero to live
          </p>
          <h2
            className="mt-2 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]"
            style={{ fontFamily: "var(--font-dosis), sans-serif" }}
          >
            Setup feels like a story,
            <span className="block bg-gradient-to-r from-[#FF5C62] to-[#926efb] bg-clip-text text-transparent">
              not a checklist.
            </span>
          </h2>
          <p className="mt-4 max-w-lg text-base text-gray-600">
            Three beats. Click through — or sit back and watch it play.
          </p>
        </div>

        <div className="mt-10 grid items-stretch gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-12">
          {/* Story rail */}
          <div className="flex flex-col justify-center gap-2">
            {STORY.map((s, i) => {
              const on = step === i;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(i)}
                  className={cn(
                    "group relative rounded-2xl border px-4 py-4 text-left transition-all duration-300 sm:px-5",
                    on
                      ? "border-transparent bg-white shadow-xl"
                      : "border-transparent bg-transparent hover:bg-white/70",
                  )}
                  style={
                    on
                      ? {
                          boxShadow: `0 18px 40px ${s.accent}22`,
                          outline: `2px solid ${s.accent}`,
                        }
                      : undefined
                  }
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-transform",
                        on ? "scale-110 text-white" : "bg-white text-gray-400 ring-1 ring-rose-100",
                      )}
                      style={on ? { backgroundColor: s.accent } : undefined}
                    >
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <p
                        className="text-[10px] font-bold uppercase tracking-[0.16em]"
                        style={{ color: on ? s.accent : "#9ca3af" }}
                      >
                        {s.label}
                      </p>
                      <p className="mt-0.5 text-base font-semibold text-gray-900 sm:text-lg">
                        {s.title}
                      </p>
                      <p
                        className={cn(
                          "mt-1 text-sm leading-relaxed text-gray-600 transition-opacity",
                          on ? "opacity-100" : "opacity-70",
                        )}
                      >
                        {s.body}
                      </p>
                    </div>
                  </div>
                  {on && (
                    <div className="mt-3 h-1 overflow-hidden rounded-full bg-rose-100">
                      <div
                        key={s.id}
                        className="h-full origin-left animate-[storyBar_4.5s_linear_forwards] rounded-full"
                        style={{ backgroundColor: s.accent }}
                      />
                    </div>
                  )}
                </button>
              );
            })}
            <Link
              href="/how-it-works"
              className="mt-2 pl-1 text-sm font-semibold text-[#d63a40] underline-offset-4 hover:underline"
            >
              See the full walkthrough →
            </Link>
          </div>

          {/* Stage */}
          <div
            key={current.id}
            className="relative min-h-[22rem] animate-[stageIn_0.45s_ease-out_both] rounded-[1.75rem] border border-rose-100/80 bg-white p-5 shadow-2xl shadow-rose-200/30 sm:min-h-[24rem] sm:p-7"
          >
            <div
              className="pointer-events-none absolute -right-6 -top-6 h-28 w-28 rounded-full blur-2xl"
              style={{ backgroundColor: `${current.accent}33` }}
            />
            {step === 0 && <StagePick />}
            {step === 1 && <StagePaste />}
            {step === 2 && <StageGrow />}
          </div>
        </div>
      </div>

      <style>{`
        @keyframes storyBar {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
        @keyframes stageIn {
          from { opacity: 0; transform: translateY(12px) scale(0.985); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes floaty {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }
        @keyframes popIn {
          from { opacity: 0; transform: scale(0.92); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes slideIn {
          from { opacity: 0; transform: translateX(-8px); }
          to { opacity: 1; transform: translateX(0); }
        }
      `}</style>
    </section>
  );
}
