"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Scene = {
  brand: string;
  offer: string;
  link: string;
  toast: string;
  clicks: number;
};

const scenes: Scene[] = [
  {
    brand: "Harbor Lane",
    offer: "Give 20%, get $15 credit",
    link: "harborlane.com/r/maya",
    toast: "Sam joined through Maya’s link",
    clicks: 128,
  },
  {
    brand: "Weekend Stack",
    offer: "Share → unlock a free month",
    link: "weekendstack.com/r/jordan",
    toast: "Priya signed up from Jordan’s invite",
    clicks: 214,
  },
  {
    brand: "Northside Dental",
    offer: "Give $25, get $25",
    link: "northsidedental.com/r/dana",
    toast: "Tom booked a cleaning via Dana",
    clicks: 89,
  },
];

export function HeroCampaignSlideshow() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [toastKey, setToastKey] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % scenes.length);
      setToastKey((k) => k + 1);
      setCopied(false);
    }, 4200);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const copyTimer = window.setTimeout(() => setCopied(true), 900);
    return () => window.clearTimeout(copyTimer);
  }, [activeIndex]);

  const scene = scenes[activeIndex];

  return (
    <div className="relative mx-auto w-full max-w-xl">
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-6 rounded-[2rem] bg-[#FF5C62]/25 blur-3xl sm:-inset-10"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-8 top-8 hidden h-28 w-28 rounded-full bg-white/10 blur-2xl sm:block"
      />

      <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-white shadow-2xl shadow-black/40 ring-1 ring-black/10">
        {/* Browser chrome */}
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2.5">
          <div className="flex gap-1.5">
            <span className="size-2.5 rounded-full bg-red-400/90" />
            <span className="size-2.5 rounded-full bg-amber-400/90" />
            <span className="size-2.5 rounded-full bg-emerald-400/90" />
          </div>
          <div className="ml-1 flex min-w-0 flex-1 items-center rounded-md border border-slate-200/80 bg-white px-2.5 py-1">
            <span className="truncate font-mono text-[10px] text-slate-500 sm:text-[11px]">
              {scene.brand.toLowerCase().replace(/\s+/g, "")}.com
            </span>
          </div>
        </div>

        <div className="relative bg-gradient-to-b from-rose-50/90 via-white to-white px-4 pb-12 pt-5 sm:px-6 sm:pb-14 sm:pt-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                Referral widget
              </p>
              <p
                key={scene.brand}
                className="mt-1 animate-[fadeUp_0.45s_ease-out_both] text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
                style={{ fontFamily: "var(--font-dosis), sans-serif" }}
              >
                {scene.brand}
              </p>
              <p
                key={scene.offer}
                className="mt-0.5 animate-[fadeUp_0.45s_ease-out_both] text-sm text-slate-600"
                style={{ animationDelay: "60ms" }}
              >
                {scene.offer}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
              Live
            </span>
          </div>

          <div className="mt-4 rounded-xl border border-rose-100 bg-white p-3 shadow-sm sm:p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-medium text-slate-500">Your share link</p>
                <p
                  key={scene.link}
                  className="mt-0.5 truncate font-mono text-xs text-slate-800 sm:text-sm"
                >
                  {scene.link}
                </p>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-white transition-all duration-500",
                  copied ? "scale-100 bg-[#D63A40]" : "scale-95 bg-slate-300",
                )}
              >
                {copied ? "Copied" : "Copy"}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {["X", "Facebook", "Email", "SMS"].map((label, i) => (
                <span
                  key={`${scene.brand}-${label}`}
                  className="inline-flex animate-[fadeUp_0.4s_ease-out_both] items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-700"
                  style={{ animationDelay: `${80 + i * 50}ms` }}
                >
                  {label}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-slate-500">
            <span>
              <span
                key={scene.clicks}
                className="inline-block animate-[fadeUp_0.4s_ease-out_both] font-semibold tabular-nums text-slate-800"
              >
                {scene.clicks.toLocaleString()}
              </span>{" "}
              clicks this week
            </span>
            <div className="flex gap-1.5">
              {scenes.map((_, idx) => (
                <span
                  key={idx}
                  className={cn(
                    "h-1.5 rounded-full transition-all duration-500",
                    idx === activeIndex ? "w-5 bg-[#D63A40]" : "w-1.5 bg-rose-200",
                  )}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Live referral toast — sits on the mockup edge */}
      <div
        key={toastKey}
        className="absolute -bottom-3 left-4 right-4 z-10 animate-[fadeUp_0.5s_ease-out_both] sm:left-auto sm:right-6 sm:w-80"
      >
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200/80 bg-white px-3 py-2.5 shadow-xl shadow-black/20">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-bold text-emerald-700">
            ✓
          </span>
          <p className="min-w-0 text-xs font-medium leading-snug text-slate-800">
            {scene.toast}
          </p>
        </div>
      </div>
    </div>
  );
}
