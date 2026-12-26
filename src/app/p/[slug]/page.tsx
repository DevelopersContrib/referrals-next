import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ExternalLinkIcon } from "lucide-react";
import { BrandLogo } from "@/components/brands/brand-logo";
import { auth } from "@/lib/auth";
import {
  brandMustShowBranding,
  shouldShowBrandPublishCta,
} from "@/lib/member-subscription";
import { DEFAULT_PAID_PLAN_ID } from "@/lib/billing-constants";
import { findPublicBrandBySlug } from "@/lib/public-campaign-server";
import { ReferralsSiteHeader } from "@/components/public/referrals-site-header";
import { formatBrandName, formatCount } from "@/lib/format-brand";
import { siteUrl } from "@/lib/site-url";
import { shouldNoindexBrand } from "@/lib/seo-indexable-brands";
import { outboundBrandHref } from "@/lib/refer-links";
import { saleCampaignIds } from "@/lib/sale-goal";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const brand = await findPublicBrandBySlug(slug);
  if (!brand) return { title: "Referral Program" };

  const name = formatBrandName(brand.domain) || "Brand";
  const title = `${name} Referral Program`;
  const description =
    brand.description?.trim() ||
    `Explore the ${name} referral program. Share campaigns, track invites, and earn rewards.`;
  const url = siteUrl(`/p/${brand.slug || slug}`);
  const [noindex, showBranding] = await Promise.all([
    shouldNoindexBrand(brand),
    brandMustShowBranding(brand.id),
  ]);

  return {
    // White-label brands: no Referrals.com in the tab or link previews.
    title: showBranding ? title : { absolute: title },
    description,
    alternates: { canonical: url },
    ...(noindex ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title: showBranding ? `${title} | Referrals.com` : title,
      description,
      url,
      siteName: showBranding ? "Referrals.com" : name,
      type: "website",
    },
  };
}

export default async function PublicBrandPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const brand = await findPublicBrandBySlug(slug);

  if (!brand) notFound();

  const showBranding = await brandMustShowBranding(brand.id);
  const session = await auth();
  const viewerId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  const isOwner = viewerId > 0 && brand.member_id === viewerId;
  const isViewerAdmin = Boolean(
    (session?.user as { isAdmin?: boolean } | undefined)?.isAdmin,
  );
  const showPublishCta =
    isOwner &&
    (await shouldShowBrandPublishCta({
      brandId: brand.id,
      viewerMemberId: viewerId,
      isViewerAdmin,
    }));

  const campaigns = await prisma.member_campaigns.findMany({
    where: { url_id: brand.id, publish: "public" },
    orderBy: { date_added: "desc" },
  });

  const perSale = await saleCampaignIds(campaigns.map((c) => c.id));

  const brandWebsite = outboundBrandHref(brand);

  return (
    <div className="min-h-screen bg-gray-50">
      {showBranding && <ReferralsSiteHeader />}
      {showPublishCta && (
        <div
          role="status"
          className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-center text-sm font-medium text-amber-950"
        >
          {formatBrandName(brand.domain) || brand.domain} is not live yet.{" "}
          <a
            href={`/billing/plan/${DEFAULT_PAID_PLAN_ID}?brandId=${brand.id}`}
            className="font-semibold underline"
          >
            Publish {formatBrandName(brand.domain) || brand.domain}
          </a>
        </div>
      )}

      <header className="bg-white border-b">
        <div className="max-w-4xl mx-auto px-4 py-6 flex items-center gap-4">
          {/* Brand logo from brandidentity.com/logo/<domain> (with graceful fallback chain) */}
          <BrandLogo
            domain={brand.domain}
            logoUrl={brand.logo_url}
            imgClassName="h-14 w-14 shrink-0 rounded-xl border bg-white object-contain p-1"
            fallbackClassName="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border bg-gray-100 text-2xl font-bold text-gray-500"
          />
          <div className="min-w-0">
            {brandWebsite ? (
              <a
                href={brandWebsite}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-1.5"
              >
                <h1 className="text-2xl font-bold group-hover:text-brand">
                  {formatBrandName(brand.domain)}
                </h1>
                <ExternalLinkIcon className="size-4 text-gray-400 transition-colors group-hover:text-brand" />
              </a>
            ) : (
              <h1 className="text-2xl font-bold">
                {formatBrandName(brand.domain)}
              </h1>
            )}
            {brand.description && (
              <p className="mt-1 text-gray-600">{brand.description}</p>
            )}
          </div>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-4 py-8">
        <h2 className="text-lg font-semibold mb-4">Active Campaigns</h2>
        {campaigns.length === 0 ? (
          <p className="text-gray-500">No active campaigns at the moment.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {campaigns.map((campaign) => (
              <Link
                key={campaign.id}
                href={`/p/${slug}/campaign/${campaign.id}`}
                className="block rounded-lg border bg-white p-6 shadow-sm hover:shadow-md transition-shadow"
              >
                <h3 className="font-semibold">{campaign.name}</h3>
                <p className="mt-1 text-sm text-gray-500">
                  {perSale.has(campaign.id)
                    ? "Goal: every sale"
                    : campaign.goal_type === "visit"
                    ? `Goal: ${formatCount(campaign.num_visits ?? 0, "visit")}`
                    : `Goal: ${formatCount(campaign.num_signups ?? 0, "signup")}`}
                </p>
              </Link>
            ))}
          </div>
        )}
      </main>
      {showBranding && (
        <footer className="border-t bg-white mt-8 py-4 text-center text-sm text-gray-400">
          Powered by{" "}
          <a href="https://referrals.com" className="text-blue-600 hover:underline">
            Referrals.com
          </a>
        </footer>
      )}
    </div>
  );
}
