import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getFooterActivity } from "@/lib/footer-activity";
import { AuthHeroPanel } from "@/components/auth/auth-hero-panel";
import { SignInForm } from "@/components/auth/signin-form";
import { NetworkViaNote } from "@/components/auth/network-via-note";
import { SignupFomoStrip } from "@/components/auth/signup-fomo-strip";
import { siteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

const LOGO_URL =
  "https://d1p6j71028fbjm.cloudfront.net/logos/logo-new-referral-1.png";

export const metadata: Metadata = {
  title: "Sign in",
  description:
    "Sign in to your Referrals.com account to manage campaigns, track referrals, and grow your business.",
  alternates: { canonical: siteUrl("/signin") },
  openGraph: {
    title: "Sign in — Referrals.com",
    description:
      "Sign in to your Referrals.com account and keep your referral programs growing.",
    url: siteUrl("/signin"),
    siteName: "Referrals.com",
    images: [{ url: "/images/logo/logo.png", width: 284, height: 90 }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Sign in — Referrals.com",
    description:
      "Sign in to your Referrals.com account and keep your referral programs growing.",
  },
};

export default async function SignInPage({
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
          <div className="lg:hidden">
            <SignupFomoStrip stats={stats} />
          </div>
          <NetworkViaNote via={via} />
          <SignInForm />
        </div>
      </div>
      <AuthHeroPanel stats={stats} variant="signin" />
    </div>
  );
}
