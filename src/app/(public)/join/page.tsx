import type { Metadata } from "next";
import { VenturePage } from "@/components/marketing/venture-page";

export const metadata: Metadata = {
  title: "Join",
  description:
    "Join Referrals.com as a brand, partner, or team member. Start a referral program free, then publish when you are ready.",
  alternates: { canonical: "https://www.referrals.com/join" },
  openGraph: {
    title: "Join | Referrals.com",
    description:
      "Join Referrals.com as a brand, partner, or team member. Start a referral program free.",
    url: "https://www.referrals.com/join",
  },
};

export default function JoinPage() {
  return (
    <VenturePage
      eyebrow="Join Referrals.com"
      title="Join the network that turns customers into a sales team"
      lead="Create a free account, launch a campaign, and invite people who already trust your brand. Setup stays free until you publish. When you are ready to go live, a brand is $9/mo."
      cards={[
        {
          title: "Join as a brand",
          body: "Open an account, add your domain, and publish a share widget, referral links, and rewards from one dashboard.",
        },
        {
          title: "Join as a partner",
          body: "Agencies and integrators can run programs for clients, or connect Referrals.com through the API and webhooks.",
        },
        {
          title: "Join the team",
          body: "Developers, marketers, and operators can apply through the staffing form. Tell us the role you want and how you can help.",
        },
      ]}
      formType="staffing"
      formTitle="Apply to join the Referrals.com team"
      primaryHref="/signup"
      primaryLabel="Create a free account"
      secondaryHref="/pricing"
      secondaryLabel="See pricing"
    />
  );
}
