import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { PLAN_CATALOG_COPY } from "@/lib/plan-catalog";
import { HeroCampaignSlideshow } from "@/components/marketing/hero-campaign-slideshow";
import { NetworkPulseBand } from "@/components/marketing/network-pulse-band";
import { CampaignTemplateShowcase } from "@/components/marketing/campaign-template-showcase";
import { HomeProductSections } from "@/components/marketing/home-product-sections";
import { HomeWhereYouSell } from "@/components/marketing/home-where-you-sell";
import { JsonLd } from "@/components/seo/json-ld";
import { getFooterActivity } from "@/lib/footer-activity";
import { siteUrl } from "@/lib/site-url";
import { useCases } from "@/lib/use-cases";
import { OFFICIAL_SOCIAL_LINKS } from "@/lib/social-links";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  // Absolute: the brand already leads this title, so the "%s | Referrals.com"
  // template from the root layout would print it twice.
  title: { absolute: "Referrals.com — Referral Program Software for Small Businesses" },
  description:
    "Launch a customer referral program in minutes: share links, a widget, rewards and leaderboards. Set up free, then $9/mo per brand when you go live.",
  alternates: { canonical: siteUrl("/") },
  openGraph: {
    title: "Referrals.com — Referral Program Software for Small Businesses",
    description:
      "Launch a customer referral program in minutes: share links, a widget, rewards and leaderboards. Set up free, then $9/mo per brand when you go live.",
    url: siteUrl("/"),
    siteName: "Referrals.com",
    images: [{ url: "/images/logo/logo.png", width: 284, height: 90 }],
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Referrals.com — Referral Program Software for Small Businesses",
    description:
      "Launch a customer referral program in minutes: share links, a widget, rewards and leaderboards. Set up free, then $9/mo per brand when you go live.",
  },
};

const testimonials = [
  {
    name: "Charwin Arbuleche",
    role: "Founder, Photostream",
    quote:
      "We needed more signups without buying more ads. Customers share a link, friends join, and we see every referral — without hiring anyone to run it.",
    avatar: "CA",
  },
  {
    name: "Maya Chen",
    role: "Owner, Harbor Lane Boutique",
    quote:
      "My regulars already told friends about the shop. Now they get a thank-you reward when those friends buy. Setup took one afternoon.",
    avatar: "MC",
  },
  {
    name: "Jordan Blake",
    role: "Creator, Weekend Stack newsletter",
    quote:
      "I give readers a share link for a free month. New subscribers show up with a referral attached — clearer than hoping people forward the email.",
    avatar: "JB",
  },
];

function formatInt(value: number) {
  return value.toLocaleString("en-US");
}

export default async function HomePage() {
  const [session, pulse] = await Promise.all([auth(), getFooterActivity()]);
  const stats = {
    weeklyCampaigns: pulse.stats.weeklyCampaigns,
    recentSignups: pulse.stats.recentSignups,
  };
  const isLoggedIn = Boolean(session?.user?.id);

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": "https://www.referrals.com/#organization",
        name: "Referrals.com",
        url: "https://www.referrals.com",
        logo: "https://www.referrals.com/images/logo/logo.png",
        sameAs: [
          OFFICIAL_SOCIAL_LINKS.twitter,
          OFFICIAL_SOCIAL_LINKS.linkedin,
          OFFICIAL_SOCIAL_LINKS.facebook,
        ],
      },
      {
        "@type": "WebSite",
        "@id": "https://www.referrals.com/#website",
        url: "https://www.referrals.com",
        name: "Referrals.com",
        publisher: { "@id": "https://www.referrals.com/#organization" },
      },
      {
        "@type": "SoftwareApplication",
        name: "Referrals.com",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        description:
          "Referral marketing platform to create campaigns, embed widgets, reward participants, and grow through word of mouth.",
        offers: {
          "@type": "Offer",
          price: "9",
          priceCurrency: "USD",
          description: PLAN_CATALOG_COPY.trialFootnote,
        },
        aggregateRating: {
          "@type": "AggregateRating",
          ratingValue: "4.8",
          ratingCount: "127",
        },
      },
    ],
  };

  return (
    <div>
      <JsonLd data={structuredData} />
      {/* Hero — centered, high contrast, product mockup as visual anchor */}
      <section className="public-hero relative overflow-hidden bg-[#140e10] pb-16 pt-8 sm:pb-20 sm:pt-10 lg:max-h-none lg:overflow-visible lg:pb-24 lg:pt-14">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_50%_-10%,rgba(255,92,98,0.35),transparent_60%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_50%_40%_at_80%_80%,rgba(214,58,64,0.18),transparent_55%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
          }}
        />

        <div className="relative mx-auto flex max-w-4xl flex-col items-center px-4 text-center sm:px-6 lg:px-8">
          <h1
            className="max-w-[18ch] text-[2.35rem] font-bold leading-[1.05] tracking-tight text-white min-[400px]:text-[2.75rem] sm:max-w-none sm:text-6xl md:text-7xl lg:text-[5.25rem] lg:leading-[0.98]"
            style={{ fontFamily: "var(--font-dosis), sans-serif" }}
          >
            Turn customers into your{" "}
            <span className="bg-gradient-to-r from-[#FF5C62] via-[#ff8a7a] to-[#ffb4a8] bg-clip-text text-transparent">
              sales team
            </span>
          </h1>

          <p className="mt-4 max-w-xl text-base leading-snug text-white/70 sm:mt-5 sm:text-lg">
            Share links, rewards, and tracking — set up free, then $9/mo per brand
            when you go live.
          </p>

          <div className="mt-6 flex w-full max-w-md flex-col gap-2.5 sm:mt-7 sm:max-w-none sm:w-auto sm:flex-row sm:justify-center sm:gap-3">
            <Link
              href="/signup?ref=home-hero"
              className="rounded-xl bg-[#D63A40] px-8 py-3.5 text-center text-sm font-semibold text-white shadow-lg shadow-[#FF5C62]/35 transition hover:bg-[#B83239]"
            >
              Set up your program free
            </Link>
            <Link
              href="/how-it-works"
              className="rounded-xl border border-white/20 bg-white/5 px-8 py-3.5 text-center text-sm font-semibold text-white backdrop-blur transition hover:bg-white/10"
            >
              See how it works
            </Link>
          </div>

          <p className="mt-4 text-xs text-white/45 sm:mt-5">
            {formatInt(stats.weeklyCampaigns)} campaigns launched this week
            <span className="mx-2 text-white/25" aria-hidden>
              ·
            </span>
            {formatInt(stats.recentSignups)} joined in the last 30 min
          </p>

          <nav
            aria-label="Referral programs by business type"
            className="mt-5 sm:mt-6"
          >
            <ul className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
              {useCases.map((u) => (
                <li key={u.slug}>
                  <Link
                    href={`/referral-program-for/${u.slug}`}
                    className="inline-flex min-h-8 items-center rounded-full border border-white/15 bg-white/5 px-3 text-xs font-medium text-white/75 transition hover:border-white/30 hover:bg-white/10 hover:text-white"
                  >
                    {u.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="mt-10 w-full sm:mt-12">
            <HeroCampaignSlideshow />
          </div>
        </div>
      </section>

      {/* Network pulse — social proof right under the hero */}
      <NetworkPulseBand data={pulse} />

      {/* Campaign templates with live mockups */}
      <CampaignTemplateShowcase />

      {/* Steps + capabilities + audiences + API (from homepage mockup) */}
      <HomeProductSections />

      {/* Social proof for owners */}
      <section className="bg-gradient-to-b from-white to-rose-50/40 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <h2
              className="text-3xl font-bold text-gray-900 sm:text-4xl"
              style={{ fontFamily: "var(--font-dosis), sans-serif" }}
            >
              Built for owners who grow by word of mouth
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-gray-600">
              Shops, SaaS, newsletters, and local businesses — people who
              already have fans, and want a simple way to reward them for
              bringing the next customer.
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {testimonials.map((testimonial) => (
              <div
                key={testimonial.name}
                className="rounded-xl border border-rose-100 bg-white p-6 shadow-sm"
              >
                <div className="mb-4 flex text-[#FF5C62]">
                  {[...Array(5)].map((_, i) => (
                    <svg
                      key={i}
                      className="h-5 w-5"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>
                <p className="text-gray-700">
                  &ldquo;{testimonial.quote}&rdquo;
                </p>
                <div className="mt-6 flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#FF5C62] to-[#926efb] text-sm font-bold text-white">
                    {testimonial.avatar}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">
                      {testimonial.name}
                    </p>
                    <p className="text-xs text-gray-500">{testimonial.role}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 5 - Simple homepage price; full catalog on /pricing */}
      <section
        id="pricing"
        className="scroll-mt-24 bg-gradient-to-b from-rose-50/30 to-orange-50/30 py-20"
      >
        <div className="mx-auto max-w-xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <h2
              className="text-3xl font-bold text-gray-900 sm:text-4xl"
              style={{ fontFamily: "var(--font-dosis), sans-serif" }}
            >
              One simple price
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-gray-600">
              Set up free. Publish when you&apos;re ready.
            </p>
          </div>

          <div className="relative mt-10 overflow-hidden rounded-2xl border-2 border-[#926efb] bg-white p-8 text-center shadow-lg shadow-violet-200/40">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#926efb] via-[#b794f9] to-[#FF5C62]" />
            <p className="text-sm font-semibold uppercase tracking-wide text-[#8056FA]">
              Per brand
            </p>
            <p className="mt-3 flex items-end justify-center gap-1">
              <span className="text-5xl font-bold tracking-tight text-gray-900">
                $9
              </span>
              <span className="mb-1.5 text-base font-medium text-gray-500">
                /mo
              </span>
            </p>
            <p className="mt-3 text-sm text-gray-600">
              Full referral program — share links, widget, rewards, tracking.
              Cancel anytime. Yearly option on the pricing page.
            </p>
            <ul className="mx-auto mt-6 max-w-xs space-y-2 text-left text-sm text-gray-700">
              {[
                "Setup free until you publish",
                "One program per brand",
                "All campaign templates included",
              ].map((line) => (
                <li key={line} className="flex items-start gap-2">
                  <span className="mt-0.5 text-[#926efb]" aria-hidden>
                    ✓
                  </span>
                  {line}
                </li>
              ))}
            </ul>
            <Link
              href={isLoggedIn ? "/billing" : "/signup?ref=home-pricing"}
              className="mt-8 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#8056FA] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-violet-300/40 transition hover:bg-[#6d45e8]"
            >
              {isLoggedIn ? "Publish your brand" : "Set up free"}
            </Link>
            <Link
              href="/pricing"
              className="mt-4 inline-block text-sm font-semibold text-[#8056FA] underline-offset-4 hover:underline"
            >
              See full pricing →
            </Link>
          </div>
        </div>
      </section>

      {/* Where referrals show up — animated mockups */}
      <HomeWhereYouSell />

      {/* Final CTA */}
      <section className="bg-gradient-to-r from-[#FF5C62] to-[#ff4f58] py-20">
        <div className="mx-auto max-w-4xl px-4 text-center">
          <h2
            className="text-3xl font-bold text-white sm:text-4xl"
            style={{ fontFamily: "var(--font-dosis), sans-serif" }}
          >
            Your best customers already talk about you
          </h2>
          <p className="mt-4 text-lg text-white/85">
            Give them a link and a reward. Track every invite. Publish for
            $9/mo when you&apos;re ready — no ad budget required.
          </p>
          <Link
            href={isLoggedIn ? "/billing" : "/signup?ref=home-footer"}
            className="mt-8 inline-block rounded-xl bg-white px-8 py-3.5 text-lg font-semibold text-[#D63A40] shadow-lg transition-all hover:bg-gray-100 hover:shadow-xl"
          >
            {isLoggedIn ? "Publish your program" : "Set up your program free"}
          </Link>
        </div>
      </section>
    </div>
  );
}
