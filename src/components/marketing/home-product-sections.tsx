import Link from "next/link";
import type { ReactNode } from "react";
import { HomeAudiences } from "@/components/marketing/home-audiences";
import { HomeFunSteps } from "@/components/marketing/home-fun-steps";

function IconBox({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex size-10 items-center justify-center rounded-xl bg-rose-100/80 text-[#D63A40]">
      {children}
    </span>
  );
}

const capabilities: { title: string; body: string; icon: ReactNode }[] = [
  {
    title: "Share links",
    body: "Every customer gets a personal link you can track from click to signup.",
    icon: (
      <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244" />
      </svg>
    ),
  },
  {
    title: "Drop-in widget",
    body: "A share modal that matches your brand. Paste one script — no redesign required.",
    icon: (
      <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75L22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3l-4.5 16.5" />
      </svg>
    ),
  },
  {
    title: "Rewards",
    body: "Coupons, points, credits, or a custom thank-you — paid when the referral actually converts.",
    icon: (
      <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.25v8.25a1.5 1.5 0 01-1.5 1.5H5.25a1.5 1.5 0 01-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 109.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1114.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
      </svg>
    ),
  },
  {
    title: "Leaderboards",
    body: "Show top referrers and turn sharing into a friendly race your audience can join.",
    icon: (
      <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 013 3h-15a3 3 0 013-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 01-.982-3.172M9.497 14.25a7.454 7.454 0 00.981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 007.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M18.75 4.236c.982.143 1.954.317 2.916.52A6.003 6.003 0 0016.27 9.728M18.75 4.236V4.5c0 2.108-.966 3.99-2.48 5.228m0 0a6.023 6.023 0 01-2.77.896m5.25-6.624V2.721" />
      </svg>
    ),
  },
  {
    title: "REST API",
    body: "Create brands, campaigns, and participants in code when the widget isn’t enough.",
    icon: (
      <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 7.5l3 2.25-3 2.25m4.5 0h3m-9 8.25h13.5A2.25 2.25 0 0021 18V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v12a2.25 2.25 0 002.25 2.25z" />
      </svg>
    ),
  },
  {
    title: "Webhooks & Zapier",
    body: "Fire events when someone shares, clicks, or earns — into the tools you already run.",
    icon: (
      <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 16.875h3.375m0 0h3.375m-3.375 0V13.5m0 3.375v3.375M6 10.5h2.25a2.25 2.25 0 002.25-2.25V6a2.25 2.25 0 00-2.25-2.25H6A2.25 2.25 0 003.75 6v2.25A2.25 2.25 0 006 10.5zm0 9.75h2.25A2.25 2.25 0 0010.5 18v-2.25a2.25 2.25 0 00-2.25-2.25H6a2.25 2.25 0 00-2.25 2.25V18A2.25 2.25 0 006 20.25zm9.75-9.75H18a2.25 2.25 0 002.25-2.25V6A2.25 2.25 0 0018 3.75h-2.25A2.25 2.25 0 0013.5 6v2.25a2.25 2.25 0 002.25 2.25z" />
      </svg>
    ),
  },
  {
    title: "Any website",
    body: "Shopify, WordPress, or plain HTML — put referrals where customers already buy from you.",
    icon: (
      <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 21v-7.5a.75.75 0 01.75-.75h3a.75.75 0 01.75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349m-16.5 11.65V9.35m0 0a3.001 3.001 0 003.75-.615A2.993 2.993 0 009.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 002.25 1.016c.896 0 1.7-.393 2.25-1.016a3.001 3.001 0 003.75.614m-16.5 0a3.004 3.004 0 01-.621-4.72L4.318 3.44A1.5 1.5 0 015.502 3h13.0a1.5 1.5 0 011.183.44l1.289 1.189A3 3 0 0119.5 9.349" />
      </svg>
    ),
  },
  {
    title: "White-label",
    body: "Run the program under your brand — useful for agencies and multi-site owners.",
    icon: (
      <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.53 16.122a3 3 0 00-5.78 1.128 2.25 2.25 0 01-2.4 2.245 4.5 4.5 0 008.4-2.245c0-.399-.078-.78-.22-1.128zm0 0a15.998 15.998 0 003.388-1.62m-5.043-.025a15.994 15.994 0 011.622-3.395m3.42 3.42a15.995 15.995 0 004.764-4.648l3.876-5.814a1.151 1.151 0 00-1.597-1.597L14.146 6.32a15.996 15.996 0 00-4.649 4.763m3.42 3.42a6.776 6.776 0 00-3.42-3.42" />
      </svg>
    ),
  },
];

/** Steps + capability grid + audiences + API — pulled from the homepage mockup. */
export function HomeProductSections() {
  return (
    <>
      <HomeFunSteps />

      {/* Simple to start. Deep when you need it. */}
      <section className="bg-gradient-to-b from-rose-50/30 to-orange-50/20 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2
              className="text-3xl font-bold text-gray-900 sm:text-4xl"
              style={{ fontFamily: "var(--font-dosis), sans-serif" }}
            >
              Simple to start. Deep when you need it.
            </h2>
            <p className="mt-3 text-gray-600">
              Everything in one program when you publish — share links, widget,
              rewards, tracking, and an API if you outgrow the no-code path.
            </p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {capabilities.map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-rose-100 bg-white p-5 shadow-sm transition hover:border-rose-200 hover:shadow-md"
              >
                <IconBox>{item.icon}</IconBox>
                <h3 className="mt-4 text-base font-semibold text-gray-900">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-gray-600">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-8 text-center">
            <Link
              href="/features"
              className="text-sm font-semibold text-[#d63a40] underline-offset-4 hover:underline"
            >
              See all features →
            </Link>
          </p>
        </div>
      </section>

      <HomeAudiences />

      {/* API */}
      <section className="bg-[#1a1523] py-16 text-white sm:py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8">
          <div>
            <h2
              className="text-3xl font-bold sm:text-4xl"
              style={{ fontFamily: "var(--font-dosis), sans-serif" }}
            >
              An API that stays out of your way
            </h2>
            <p className="mt-4 text-base text-white/75">
              Create campaigns, attribute referrals, and fire rewards from your
              own stack. Use the widget when you want speed; use the API when
              you want control.
            </p>
            <ul className="mt-6 space-y-2 text-sm text-white/80">
              {[
                "REST endpoints for brands, campaigns, and participants",
                "Webhooks for share, click, and reward events",
                "Keys and docs ready in the developer console",
              ].map((line) => (
                <li key={line} className="flex items-start gap-2">
                  <span className="mt-1 text-[#FF5C62]" aria-hidden>
                    ✓
                  </span>
                  {line}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/developer"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#D63A40] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-rose-900/30 transition hover:bg-[#B83239]"
              >
                Open developer hub
              </Link>
              <Link
                href="/developer/docs"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/20 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Read the docs
              </Link>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0f0c14] shadow-2xl shadow-black/40">
            <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
              <span className="size-2 rounded-full bg-red-400/80" />
              <span className="size-2 rounded-full bg-amber-400/80" />
              <span className="size-2 rounded-full bg-emerald-400/80" />
              <span className="ml-2 font-mono text-[10px] text-white/40">
                POST /api/v1/signups/referral
              </span>
            </div>
            <pre className="overflow-x-auto p-4 text-[11px] leading-relaxed text-emerald-300/90 sm:text-xs">
              <code>{`curl -X POST https://www.referrals.com/api/v1/signups/referral \\
  -H "Authorization: Bearer $API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "code": "https://www.referrals.com/t/AbC123...",
    "email": "friend@example.com",
    "name": "Sam Friend"
  }'`}</code>
            </pre>
          </div>
        </div>
      </section>
    </>
  );
}
