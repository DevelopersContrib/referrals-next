import type { Metadata } from "next";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  KeyIcon,
  GlobeIcon,
  ZapIcon,
  ShieldCheckIcon,
  WebhookIcon,
  CodeIcon,
  BookOpenIcon,
  LayersIcon,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Developer Knowledgebase",
  description:
    "Guides, tutorials, and best practices for integrating the Referrals.com API into your product.",
};

const GUIDES = [
  {
    icon: KeyIcon,
    title: "API Keys & Authentication",
    content: [
      "API keys are generated per member account from the dashboard at /api-keys or via POST /api/v1/members/api-key.",
      'Keys use the format ref_ followed by 48 hex characters (e.g. ref_a1b2c3...).',
      "Include your key in the X-API-Key header on every authenticated request.",
      "You can also exchange email + password for a JWT token via POST /api/v1/auth/token. Tokens expire after 30 days.",
      "Each API key has access to all brands and campaigns owned by that member account.",
    ],
  },
  {
    icon: GlobeIcon,
    title: "Brands (Domains)",
    content: [
      "A brand represents a domain/website you want to run referral campaigns for.",
      "Create a brand with POST /api/v1/brands — just pass your website URL and we auto-extract the domain.",
      "Each brand has its own campaigns, participants, and stats.",
      "You can manage multiple brands under one account — perfect for agencies or multi-site businesses.",
      "Brand stats are available at GET /api/v1/brands/:brandId/stats (total campaigns, participants, shares, clicks, impressions).",
    ],
  },
  {
    icon: LayersIcon,
    title: "Campaigns",
    content: [
      "Campaigns are referral programs tied to a specific brand.",
      'Set goal_type to "signup" or "visit" to define how rewards are triggered.',
      "num_signups controls how many referrals a participant needs before earning a reward.",
      'Campaigns can be "public" (requires a paid brand, $9/mo) or "private".',
      "Each campaign can have its own widget, lander page, reward configuration, and contest.",
    ],
  },
  {
    icon: ZapIcon,
    title: "Reward Types",
    content: [
      "Type 1 — Coupon: Upload coupon codes to the campaign. When a referral goal is met, the next available coupon is assigned and marked as used.",
      "Type 3 — Custom Message: A free-form message displayed to the participant when their goal is met.",
      "Type 5 — Cash: A dollar value recorded against the participant's reward record.",
      "Type 4 — Crypto Token (legacy): Token transfer via blockchain. Only available for VNOC-linked domains.",
      "Two-way rewards: Enable reward_invited on the campaign to also reward the newly referred user.",
    ],
  },
  {
    icon: WebhookIcon,
    title: "Webhooks & Zapier",
    content: [
      "Register webhook URLs at POST /api/v1/webhooks — we POST a JSON payload when a participant signs up.",
      "Payload includes event type, participant details, campaign ID, and signup timestamp.",
      "For Zapier: use POST /api/v1/zapier/auth to validate your key, and GET /api/v1/zapier/contacts as the polling trigger.",
      "You can scope webhooks to a specific campaign_id, or leave it null for account-wide notifications.",
    ],
  },
  {
    icon: ShieldCheckIcon,
    title: "Referral Signup Flow",
    content: [
      "Basic signup: POST /api/v1/signups — creates a participant record and fires any configured webhook.",
      "Referral signup: POST /api/v1/signups/referral — pass the share link (or its code) to track who referred whom and give rewards automatically.",
      "The code is the last part of a https://www.referrals.com/t/... link. Every signup also returns the new person's own share_url.",
      "If a participant was already invited by someone else, the API returns a message instead of overwriting the referral chain.",
      "Widget-based signups at POST /api/widget/signup handle the same flow for embedded widgets.",
    ],
  },
  {
    icon: BookOpenIcon,
    title: "Lander Pages",
    content: [
      "Each campaign can have a landing page configuration (campaign_lander) with custom header, footer, background, and fonts.",
      "Retrieve it via GET /api/v1/lander?campaign_id=123 — returns lander settings plus brand info and social URLs.",
      "If no custom lander exists, a default template is returned with the brand's background image.",
      "Lander templates are managed in the dashboard editor.",
    ],
  },
  {
    icon: CodeIcon,
    title: "Response Format & Pagination",
    content: [
      'All responses return { "success": true/false, "data": ... } or { "success": false, "error": "..." }.',
      "List endpoints support ?page=1&limit=20 (max 100 per page).",
      "Pagination metadata is included: { page, limit, total, totalPages }.",
      "HTTP status codes: 200 (success), 201 (created), 400 (bad request), 401 (unauthorized), 404 (not found), 409 (conflict), 500 (server error).",
    ],
  },
];

export default function KnowledgebasePage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="font-heading text-2xl font-bold">
          Developer Knowledgebase
        </h1>
        <p className="mt-1 text-muted-foreground">
          In-depth guides and best practices for every part of the API.
        </p>
      </div>

      <div className="space-y-6">
        {GUIDES.map((guide) => {
          const Icon = guide.icon;
          return (
            <Card
              key={guide.title}
              id={guide.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}
            >
              <CardHeader className="border-b bg-muted/50">
                <CardTitle className="flex items-center gap-2">
                  <Icon className="size-5 text-brand" />
                  {guide.title}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="divide-y divide-border">
                  {guide.content.map((item, i) => (
                    <p
                      key={i}
                      className="py-3 text-sm text-muted-foreground first:pt-0 last:pb-0"
                    >
                      {item}
                    </p>
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="mt-12 text-center">
        <p className="mb-4 text-muted-foreground">
          Can&apos;t find what you&apos;re looking for?
        </p>
        <Link href="/developer/support">
          <Button className="gap-2 bg-brand text-white hover:bg-brand-hover">
            Contact Developer Support
          </Button>
        </Link>
      </div>
    </div>
  );
}
