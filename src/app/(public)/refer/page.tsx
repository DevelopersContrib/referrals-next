import type { Metadata } from "next";
import { VenturePage } from "@/components/marketing/venture-page";

export const metadata: Metadata = {
  title: "Refer",
  description:
    "Refer a business to Referrals.com, share your member link, or send a network referral to another site.",
  alternates: { canonical: "https://www.referrals.com/refer" },
  openGraph: {
    title: "Refer | Referrals.com",
    description:
      "Refer a business to Referrals.com, share your member link, or send a network referral to another site.",
    url: "https://www.referrals.com/refer",
  },
};

export default function ReferPage() {
  return (
    <VenturePage
      eyebrow="Refer with Referrals.com"
      title="Share Referrals.com, or send a visitor to another site in the network"
      lead="Every member gets a personal Refer & Earn link. When a business signs up through that link, the referral is tracked. Signed-in members can also build network links that send traffic to another site."
      cards={[
        {
          title: "Refer a business",
          body: "Send your member link to a shop, SaaS team, or newsletter that wants a referral program. They can set up free.",
        },
        {
          title: "Open Refer and Earn",
          body: "Sign in to copy your link, see who joined, and check rewards. Members manage this from the dashboard.",
        },
        {
          title: "Ask a question first",
          body: "If you want an introduction or have a referral question, send an inquiry through the DomainDirectory form.",
        },
      ]}
      formType="inquire"
      formTitle="Send a Referrals.com inquiry"
      primaryHref="/signup"
      primaryLabel="Get your referral link"
      secondaryHref="/dashboard/refer"
      secondaryLabel="Open Refer and Earn"
    />
  );
}
