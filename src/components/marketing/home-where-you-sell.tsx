"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const PANELS = [
  {
    id: "site",
    title: "On your website",
    body: "Drop in a share widget or landing page so visitors can invite friends without leaving your brand.",
    accent: "#FF5C62",
  },
  {
    id: "order",
    title: "After every order or signup",
    body: "Hand happy customers a personal link when they’re most likely to recommend you.",
    accent: "#926efb",
  },
  {
    id: "channels",
    title: "Across your channels",
    body: "Shopify, WordPress, or plain HTML — no engineering team required.",
    accent: "#D63A40",
  },
] as const;

function SiteMockup({ active }: { active: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-rose-100 bg-white shadow-inner">
      <div className="flex items-center gap-1.5 border-b border-gray-100 bg-gray-50 px-2.5 py-1.5">
        <span className="size-1.5 rounded-full bg-red-400/80" />
        <span className="size-1.5 rounded-full bg-amber-400/80" />
        <span className="size-1.5 rounded-full bg-emerald-400/80" />
        <span className="ml-1 truncate font-mono text-[9px] text-gray-400">
          yourbrand.com
        </span>
      </div>
      <div className="relative bg-gradient-to-br from-rose-50/80 to-white p-3">
        <div className="h-2 w-2/3 rounded bg-gray-200/80" />
        <div className="mt-1.5 h-1.5 w-full rounded bg-gray-100" />
        <div className="mt-1 h-1.5 w-4/5 rounded bg-gray-100" />
        <div
          className={cn(
            "mt-3 rounded-lg border bg-white p-2.5 shadow-md transition-all duration-500",
            active
              ? "translate-y-0 border-[#FF5C62]/40 opacity-100"
              : "translate-y-2 border-rose-100 opacity-70",
          )}
        >
          <p className="text-[10px] font-bold text-gray-900">Invite a friend</p>
          <p className="mt-0.5 text-[9px] text-gray-500">
            Share your link · earn $10 credit
          </p>
          <div className="mt-2 flex gap-1">
            {["Copy", "Email", "Share"].map((label, i) => (
              <span
                key={label}
                className={cn(
                  "rounded-md px-1.5 py-0.5 text-[8px] font-semibold transition-all duration-300",
                  active && i === 0
                    ? "bg-[#FF5C62] text-white"
                    : "bg-rose-50 text-gray-600",
                )}
                style={{ transitionDelay: active ? `${i * 80}ms` : "0ms" }}
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function OrderMockup({ active }: { active: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-violet-100 bg-white shadow-inner">
      <div className="bg-gradient-to-r from-[#926efb] to-[#b794f9] px-3 py-2 text-white">
        <p className="text-[9px] font-medium text-white/80">Order confirmed</p>
        <p className="text-[11px] font-bold">Thanks, Maya!</p>
      </div>
      <div className="space-y-2 p-3">
        <div className="flex justify-between text-[9px] text-gray-500">
          <span>#48291</span>
          <span>$64.00</span>
        </div>
        <div
          className={cn(
            "rounded-lg border p-2.5 transition-all duration-500",
            active
              ? "border-violet-200 bg-violet-50/80 shadow-sm"
              : "border-gray-100 bg-gray-50/50",
          )}
        >
          <p className="text-[10px] font-bold text-gray-900">
            Give a friend 20% off
          </p>
          <p className="mt-0.5 font-mono text-[9px] text-violet-700">
            yourbrand.com/r/maya
          </p>
          <div
            className={cn(
              "mt-2 h-1.5 overflow-hidden rounded-full bg-violet-100 transition-opacity",
              active ? "opacity-100" : "opacity-40",
            )}
          >
            <div
              className={cn(
                "h-full rounded-full bg-[#926efb] transition-[width] duration-700 ease-out",
                active ? "w-[72%]" : "w-[20%]",
              )}
            />
          </div>
          <p className="mt-1 text-[8px] text-gray-500">
            {active ? "3 friends opened your link" : "Your share link"}
          </p>
        </div>
      </div>
    </div>
  );
}

function ChannelsMockup({ active }: { active: boolean }) {
  const channels = [
    { name: "Shopify", tone: "bg-emerald-50 text-emerald-800 border-emerald-100" },
    { name: "WordPress", tone: "bg-sky-50 text-sky-800 border-sky-100" },
    { name: "HTML", tone: "bg-amber-50 text-amber-900 border-amber-100" },
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-rose-100 bg-gradient-to-b from-white to-rose-50/50 p-3 shadow-inner">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-gray-400">
        One script · any site
      </p>
      <div className="mt-2 space-y-1.5">
        {channels.map((ch, i) => (
          <div
            key={ch.name}
            className={cn(
              "flex items-center justify-between rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-all duration-400",
              ch.tone,
              active ? "translate-x-0 opacity-100" : "translate-x-1 opacity-70",
            )}
            style={{
              transitionDelay: active ? `${i * 100}ms` : "0ms",
              transform: active ? undefined : `translateX(${4 + i * 2}px)`,
            }}
          >
            <span>{ch.name}</span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[8px] font-bold",
                active ? "bg-white/80 text-emerald-700" : "bg-white/50 text-gray-500",
              )}
            >
              {active ? "ready" : "…"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HomeWhereYouSell() {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setActive((prev) => (prev + 1) % PANELS.length);
    }, 3800);
    return () => window.clearInterval(id);
  }, []);

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-white to-rose-50/40 py-20">
      <div className="pointer-events-none absolute -left-10 top-20 h-48 w-48 rounded-full bg-[#FF5C62]/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-8 bottom-10 h-40 w-40 rounded-full bg-[#926efb]/10 blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <h2
            className="text-3xl font-bold text-gray-900 sm:text-4xl"
            style={{ fontFamily: "var(--font-dosis), sans-serif" }}
          >
            Meet customers where they already buy from you
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-gray-600">
            You don&apos;t need a stack of marketing tools. You need a link, a
            reward, and a place on your site for happy customers to share.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-3">
          {PANELS.map((panel, i) => {
            const isActive = active === i;
            return (
              <button
                key={panel.id}
                type="button"
                onClick={() => setActive(i)}
                className={cn(
                  "rounded-2xl border bg-white p-5 text-left shadow-sm transition-all duration-300",
                  isActive
                    ? "border-transparent shadow-xl -translate-y-1"
                    : "border-rose-100 hover:border-rose-200 hover:-translate-y-0.5",
                )}
                style={
                  isActive
                    ? {
                        outline: `2px solid ${panel.accent}`,
                        boxShadow: `0 18px 40px ${panel.accent}22`,
                      }
                    : undefined
                }
              >
                <div className="min-h-[9.5rem]">
                  {i === 0 && <SiteMockup active={isActive} />}
                  {i === 1 && <OrderMockup active={isActive} />}
                  {i === 2 && <ChannelsMockup active={isActive} />}
                </div>
                <h3 className="mt-4 text-lg font-semibold text-gray-900">
                  {panel.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-gray-600">
                  {panel.body}
                </p>
                {isActive && (
                  <div className="mt-3 h-1 overflow-hidden rounded-full bg-rose-100">
                    <div
                      key={panel.id}
                      className="h-full origin-left animate-[whereProgress_3.8s_linear_forwards] rounded-full"
                      style={{ backgroundColor: panel.accent }}
                    />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <style>{`
        @keyframes whereProgress {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
      `}</style>
    </section>
  );
}
