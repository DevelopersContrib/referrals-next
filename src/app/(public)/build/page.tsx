import type { Metadata } from "next";
import { VenturePage } from "@/components/marketing/venture-page";

export const metadata: Metadata = {
  title: "Build",
  description:
    "Build a referral program on Referrals.com. Paste a widget, ship an API integration, or partner with us on client brands.",
  alternates: { canonical: "https://www.referrals.com/build" },
  openGraph: {
    title: "Build | Referrals.com",
    description:
      "Build a referral program on Referrals.com with a widget, API, or partner integration.",
    url: "https://www.referrals.com/build",
  },
};

export default function BuildPage() {
  return (
    <VenturePage
      eyebrow="Build on Referrals.com"
      title="Build a referral loop that matches how your customers already share"
      lead="Pick a campaign template, paste the widget, or wire the REST API. Referrals.com tracks the click, the signup, and the reward so you can grow without buying more ads."
      cards={[
        {
          title: "Build with the widget",
          body: "Drop a branded share modal onto Shopify, WordPress, or plain HTML. Customers invite friends without leaving your site.",
        },
        {
          title: "Build with the API",
          body: "Create brands, campaigns, and participants in code. Webhooks fire when someone shares, clicks, or earns.",
        },
        {
          title: "Build as a partner",
          body: "Agencies and product teams can white-label the program and send a partnership inquiry through DomainDirectory.",
        },
      ]}
      formType="partner"
      formTitle="Send a Referrals.com partnership inquiry"
      primaryHref="/developer/docs"
      primaryLabel="Read developer docs"
      secondaryHref="/campaign-templates"
      secondaryLabel="Browse templates"
    />
  );
}
