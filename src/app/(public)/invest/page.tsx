import type { Metadata } from "next";
import { VenturePage } from "@/components/marketing/venture-page";

export const metadata: Metadata = {
  title: "Invest",
  description:
    "Invest in Referrals.com or submit an offer for the domain through DomainDirectory.",
  alternates: { canonical: "https://www.referrals.com/invest" },
  openGraph: {
    title: "Invest | Referrals.com",
    description:
      "Invest in Referrals.com or submit an offer for the domain through DomainDirectory.",
    url: "https://www.referrals.com/invest",
  },
};

export default function InvestPage() {
  return (
    <VenturePage
      eyebrow="Invest in Referrals.com"
      title="Back the referral network brands already use to grow by word of mouth"
      lead="Referrals.com is the public home for referral programs, share links, and network attribution. If you want to acquire the domain or open an investment conversation, send the offer through DomainDirectory."
      cards={[
        {
          title: "A live referral network",
          body: "Brands publish campaigns, customers share personal links, and the network records clicks, signups, and rewards.",
        },
        {
          title: "Submit an offer",
          body: "The DomainDirectory offer form collects your bid, phone, and contact preference for referrals.com.",
        },
        {
          title: "Talk through the terms",
          body: "Use the form for availability, lead time, and terms. The team follows up from the DomainDirectory submission.",
        },
      ]}
      formType="offer"
      formTitle="Submit an offer for Referrals.com"
      primaryHref="/about"
      primaryLabel="Read about Referrals.com"
      secondaryHref="/contact"
      secondaryLabel="Contact the team"
    />
  );
}
