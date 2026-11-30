import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getFooterActivity } from "@/lib/footer-activity";
import { AuthHeroPanel } from "@/components/auth/auth-hero-panel";
import { SignupForm } from "@/components/auth/signup-form";
import { NetworkViaNote } from "@/components/auth/network-via-note";
import { siteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

const LOGO_URL =
  "https://d1p6j71028fbjm.cloudfront.net/logos/logo-new-referral-1.png";

export const metadata: Metadata = {
  title: "Create your account",
  description:
    "Create your Referrals.com account, set up a brand, and pay $9/mo per brand to publish.",
  alternates: { canonical: siteUrl("/signup") },
  openGraph: {
    title: "Create your account — Referrals.com",
    description:
      "Set up a brand for free. Pay $9/mo per brand to publish it and accept signups.",
    url: siteUrl("/signup"),
    siteName: "Referrals.com",
    images: [{ url: "/images/logo/logo.png", width: 284, height: 90 }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Create your account — Referrals.com",
    description:
      "Set up a brand for free. Pay $9/mo per brand to publish it and accept signups.",
  },
  robots: { index: true, follow: true },
};

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ via?: string | string[] }>;
}) {
  const [pulse, { via }] = await Promise.all([
    getFooterActivity(),
    searchParams,
  ]);

  const stats = {
    recentSignups: pulse.stats.recentSignups,
    totalShares: pulse.stats.shares,
    brands: pulse.stats.brands,
    weeklyCampaigns: pulse.stats.weeklyCampaigns,
    impressions: pulse.stats.impressions,
    participants: pulse.stats.participants,
  };

  return (
    <div className="grid min-h-dvh bg-white lg:min-h-screen lg:grid-cols-2">
      <div className="relative flex flex-col items-center justify-center px-4 py-8 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-8 sm:py-10">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(ellipse_at_top,rgba(255,92,98,0.12),transparent_70%)] lg:hidden"
        />
        <Link
          href="/"
          className="relative mb-5 flex h-9 items-center lg:mb-8 lg:hidden"
        >
          <Image
            src={LOGO_URL}
            alt="Referrals.com"
            width={142}
            height={45}
            priority
            unoptimized
            className="h-full w-auto object-contain"
          />
        </Link>
        <div className="relative w-full max-w-sm">
          <NetworkViaNote via={via} />
          <SignupForm
            stats={stats}
            googleEnabled={
              Boolean(process.env.GOOGLE_CLIENT_ID?.trim()) &&
              Boolean(process.env.GOOGLE_CLIENT_SECRET?.trim())
            }
          />
        </div>
      </div>
      <AuthHeroPanel stats={stats} variant="signup" />
    </div>
  );
}
