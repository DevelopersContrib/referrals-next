"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

const AUDIENCES = [
  {
    id: "owners",
    eyebrow: "No code",
    title: "Website owners",
    body: "Create a campaign, paste the widget, reward shares — without waiting on a developer.",
    href: "/signup?ref=home-owners",
    cta: "Start free",
    accent: "#FF5C62",
    soft: "rgba(255,92,98,0.14)",
  },
  {
    id: "agencies",
    eyebrow: "Full control",
    title: "Integrators & agencies",
    body: "APIs, webhooks, and white-label so every client brand gets its own program.",
    href: "/developer",
    cta: "See the API",
    accent: "#926efb",
    soft: "rgba(146,110,251,0.14)",
  },
  {
    id: "creators",
    eyebrow: "Creative loops",
    title: "Creators & innovators",
    body: "Invite loops, leaderboards, and voting contests that turn fans into customers.",
    href: "/campaign-templates",
    cta: "Browse templates",
    accent: "#D63A40",
    soft: "rgba(214,58,64,0.14)",
  },
] as const;

function OwnersMock({ active }: { active: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-rose-100 bg-white shadow-inner">
      <div className="flex items-center gap-1.5 border-b border-gray-100 bg-gray-50 px-2.5 py-1.5">
        <span className="size-1.5 rounded-full bg-red-400/80" />
        <span className="size-1.5 rounded-full bg-amber-400/80" />
        <span className="size-1.5 rounded-full bg-emerald-400/80" />
        <span className="ml-1 font-mono text-[9px] text-gray-400">yourshop.com</span>
      </div>
      <div className="relative bg-gradient-to-br from-rose-50 to-white p-3">
        <div className="h-1.5 w-1/2 rounded bg-gray-200" />
        <div className="mt-1 h-1 w-full rounded bg-gray-100" />
        <div
          className={cn(
            "absolute bottom-2 right-2 rounded-lg border bg-white p-2 shadow-lg transition-all duration-500",
            active
              ? "translate-y-0 scale-100 border-[#FF5C62]/50 opacity-100"
              : "translate-y-3 scale-95 border-rose-100 opacity-60",
          )}
        >
          <p className="text-[9px] font-bold text-gray-900">Refer & earn</p>
          <p className="text-[8px] text-gray-500">Paste · go live</p>
          <span
            className={cn(
              "mt-1.5 inline-flex rounded px-1.5 py-0.5 text-[8px] font-bold text-white transition-colors",
              active ? "bg-[#FF5C62]" : "bg-gray-300",
            )}
          >
            Widget live
          </span>
        </div>
        <div className="h-16" />
      </div>
    </div>
  );
}

function AgencyMock({ active }: { active: boolean }) {
  const clients = [
    { name: "Client A", status: "Live" },
    { name: "Client B", status: "Live" },
    { name: "Client C", status: "Setup" },
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-violet-100 bg-[#0f0c14] shadow-inner">
      <div className="flex items-center justify-between border-b border-white/10 px-2.5 py-1.5">
        <span className="font-mono text-[9px] text-white/40">agency console</span>
        <span className="rounded-full bg-violet-500/20 px-1.5 py-0.5 text-[8px] font-bold text-violet-300">
          API
        </span>
      </div>
      <div className="space-y-1.5 p-2.5">
        {clients.map((c, i) => (
          <div
            key={c.name}
            className={cn(
              "flex items-center justify-between rounded-md border px-2 py-1.5 text-[10px] transition-all duration-400",
              active
                ? "border-violet-400/30 bg-white/5 text-white"
                : "border-white/5 bg-white/[0.02] text-white/50",
            )}
            style={{ transitionDelay: active ? `${i * 90}ms` : "0ms" }}
          >
            <span className="font-medium">{c.name}</span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[8px] font-bold",
                c.status === "Live" && active
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-white/10 text-white/40",
              )}
            >
              {c.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function CreatorMock({ active }: { active: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-rose-100 bg-white shadow-inner">
      <div className="bg-gradient-to-r from-[#D63A40] to-[#FF5C62] px-3 py-2 text-white">
        <p className="text-[9px] text-white/80">This week&apos;s contest</p>
        <p className="text-[11px] font-bold">Top sharers</p>
      </div>
      <ul className="space-y-1 p-2.5">
        {[
          { name: "Alex", pts: "420" },
          { name: "Sam", pts: "310" },
          { name: "You", pts: "280" },
        ].map((row, i) => (
          <li
            key={row.name}
            className={cn(
              "flex items-center justify-between rounded-md px-2 py-1.5 text-[10px] transition-all duration-400",
              row.name === "You" && active
                ? "bg-rose-50 ring-1 ring-[#FF5C62]/40"
                : "bg-gray-50",
              active ? "opacity-100" : "opacity-70",
            )}
            style={{ transitionDelay: active ? `${i * 80}ms` : "0ms" }}
          >
            <span className="font-semibold text-gray-800">
              {i + 1}. {row.name}
            </span>
            <span className="font-bold tabular-nums text-gray-700">{row.pts}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HomeAudiences() {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setActive((prev) => (prev + 1) % AUDIENCES.length);
    }, 4000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <section className="relative overflow-hidden bg-white py-16 sm:py-20">
      <div className="pointer-events-none absolute left-1/3 top-0 h-44 w-44 -translate-x-1/2 rounded-full bg-[#FF5C62]/8 blur-3xl" />
      <div className="pointer-events-none absolute right-1/4 bottom-0 h-36 w-36 rounded-full bg-[#926efb]/10 blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D63A40]">
            Who it&apos;s for
          </p>
          <h2
            className="mt-2 text-3xl font-bold text-gray-900 sm:text-4xl"
            style={{ fontFamily: "var(--font-dosis), sans-serif" }}
          >
            Built for the people who grow by word of mouth
          </h2>
          <p className="mt-3 text-gray-600">
            Paste a script, ship an integration, or invent a share loop — same
            platform, three ways in.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-3">
          {AUDIENCES.map((a, i) => {
            const isActive = active === i;
            return (
              <div
                key={a.id}
                role="button"
                tabIndex={0}
                onClick={() => setActive(i)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setActive(i);
                  }
                }}
                className={cn(
                  "flex cursor-pointer flex-col rounded-3xl border bg-white p-5 text-left shadow-sm transition-all duration-300",
                  isActive
                    ? "border-transparent shadow-xl -translate-y-1"
                    : "border-rose-100 hover:border-rose-200 hover:-translate-y-0.5",
                )}
                style={
                  isActive
                    ? {
                        outline: `2px solid ${a.accent}`,
                        boxShadow: `0 20px 48px ${a.soft}`,
                      }
                    : undefined
                }
              >
                <div className="min-h-[9rem]">
                  {i === 0 && <OwnersMock active={isActive} />}
                  {i === 1 && <AgencyMock active={isActive} />}
                  {i === 2 && <CreatorMock active={isActive} />}
                </div>

                <span
                  className="mt-4 inline-flex w-fit rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                  style={{ backgroundColor: a.soft, color: a.accent }}
                >
                  {a.eyebrow}
                </span>
                <h3 className="mt-2 text-lg font-semibold text-gray-900">
                  {a.title}
                </h3>
                <p className="mt-1.5 flex-1 text-sm leading-relaxed text-gray-600">
                  {a.body}
                </p>
                <Link
                  href={a.href}
                  className="mt-4 text-sm font-semibold underline-offset-4 hover:underline"
                  style={{ color: a.accent }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {a.cta} →
                </Link>
                {isActive && (
                  <div className="mt-3 h-1 overflow-hidden rounded-full bg-rose-100">
                    <div
                      key={a.id}
                      className="h-full origin-left animate-[audProgress_4s_linear_forwards] rounded-full"
                      style={{ backgroundColor: a.accent }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <style>{`
        @keyframes audProgress {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
      `}</style>
    </section>
  );
}
