import type { Metadata } from "next";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CodeBlock } from "@/components/developer/code-block";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "API Reference",
  description:
    "Complete API reference for Referrals.com. Endpoints for members, brands, campaigns, participants, webhooks, and billing.",
};

interface Endpoint {
  method: string;
  path: string;
  description: string;
  auth: boolean;
  body?: string;
  response?: string;
}

const sections: { title: string; endpoints: Endpoint[] }[] = [
  {
    title: "Authentication",
    endpoints: [
      {
        method: "POST",
        path: "/api/v1/auth/token",
        description: "Exchange email and password for a JWT token.",
        auth: false,
        body: `{ "email": "user@example.com", "password": "secret" }`,
        response: `{ "success": true, "data": { "token": "eyJ...", "member": { "id": 1, "email": "...", "name": "..." } } }`,
      },
    ],
  },
  {
    title: "Members",
    endpoints: [
      {
        method: "POST",
        path: "/api/v1/members",
        description:
          "Create a member account (requires your API key). Returns the same response whether or not the email is already registered.",
        auth: true,
        body: `{ "email": "new@example.com", "name": "Jane Doe", "password": "securepass" }`,
        response: `{ "success": true, "data": { "email": "...", "message": "Request received. ..." } }`,
      },
      {
        method: "GET",
        path: "/api/v1/members/profile",
        description: "Get authenticated member profile.",
        auth: true,
        response: `{ "success": true, "data": { "id": 1, "email": "...", "name": "...", "plan_id": 2, ... } }`,
      },
      {
        method: "POST",
        path: "/api/v1/members/api-key",
        description: "Generate a new API key.",
        auth: true,
        response: `{ "success": true, "data": { "api_key": "ref_abc123...", "date_generated": "..." } }`,
      },
      {
        method: "GET",
        path: "/api/v1/members/api-key",
        description: "Get current API key.",
        auth: true,
        response: `{ "success": true, "data": { "api_key": "ref_abc123...", "date_generated": "..." } }`,
      },
    ],
  },
  {
    title: "Brands",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/brands",
        description: "List all brands. Supports ?page=1&limit=20.",
        auth: true,
        response: `{ "success": true, "data": { "brands": [...], "pagination": { ... } } }`,
      },
      {
        method: "POST",
        path: "/api/v1/brands",
        description: "Create a new brand.",
        auth: true,
        body: `{ "url": "https://mybrand.com", "description": "My Brand" }`,
        response: `{ "success": true, "data": { "id": 5, "url": "...", "domain": "...", ... } }`,
      },
      {
        method: "GET",
        path: "/api/v1/brands/:brandId",
        description: "Get a single brand by ID.",
        auth: true,
      },
      {
        method: "PUT",
        path: "/api/v1/brands/:brandId",
        description: "Update a brand.",
        auth: true,
        body: `{ "description": "Updated description", "logo_url": "https://..." }`,
      },
      {
        method: "DELETE",
        path: "/api/v1/brands/:brandId",
        description: "Delete a brand.",
        auth: true,
      },
      {
        method: "GET",
        path: "/api/v1/brands/:brandId/stats",
        description:
          "Get brand analytics (campaigns, participants, shares, clicks, impressions).",
        auth: true,
      },
    ],
  },
  {
    title: "Campaigns",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/campaigns",
        description:
          "List campaigns. Filter with ?brand_id=5. Supports pagination.",
        auth: true,
      },
      {
        method: "POST",
        path: "/api/v1/campaigns",
        description: "Create a new campaign.",
        auth: true,
        body: `{ "name": "Summer Promo", "url_id": 5, "type_id": 1, "reward_type": 1 }`,
      },
      {
        method: "GET",
        path: "/api/v1/campaigns/:campaignId",
        description:
          "Get campaign details including widget, reward, and contest info.",
        auth: true,
      },
      {
        method: "PUT",
        path: "/api/v1/campaigns/:campaignId",
        description: "Update a campaign.",
        auth: true,
        body: `{ "name": "Updated Name", "publish": "public" }`,
      },
      {
        method: "DELETE",
        path: "/api/v1/campaigns/:campaignId",
        description: "Delete a campaign and related records.",
        auth: true,
      },
      {
        method: "GET",
        path: "/api/v1/campaigns/:campaignId/stats",
        description:
          "Get campaign stats (participants, shares, clicks, impressions, daily signups).",
        auth: true,
      },
    ],
  },
  {
    title: "Participants",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/participants",
        description:
          "List participants across your campaigns. Filter with ?campaign_id=10.",
        auth: true,
      },
      {
        method: "GET",
        path: "/api/v1/participants/:participantId",
        description:
          "Get participant detail with shares, rewards, and invited emails.",
        auth: true,
      },
      {
        method: "POST",
        path: "/api/v1/signups",
        description: "Register a participant signup externally.",
        auth: true,
        body: `{ "campaign_id": 10, "email": "participant@example.com", "name": "John" }`,
      },
    ],
  },
  {
    title: "Webhooks",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/webhooks",
        description: "List registered webhooks.",
        auth: true,
      },
      {
        method: "POST",
        path: "/api/v1/webhooks",
        description: "Register a new webhook URL.",
        auth: true,
        body: `{ "link": "https://hooks.zapier.com/...", "campaign_id": 10 }`,
        response: `{ "success": true, "data": { "id": 7, "link": "...", "secret": "whsec_..." } }`,
      },
      {
        method: "POST",
        path: "/api/v1/webhooks/:webhookId/test",
        description:
          "Send one signed test event now. Real events are signed the same way (X-Referrals-Signature) and sent again for about a day and a half if your server doesn't answer.",
        auth: true,
        response: `{ "success": true, "data": { "delivered": true, "response_status": 200 } }`,
      },
      {
        method: "PUT",
        path: "/api/v1/webhooks/:webhookId",
        description: "Update a webhook.",
        auth: true,
      },
      {
        method: "DELETE",
        path: "/api/v1/webhooks/:webhookId",
        description: "Delete a webhook.",
        auth: true,
      },
    ],
  },
  {
    title: "Zapier Integration",
    endpoints: [
      {
        method: "POST",
        path: "/api/v1/zapier/auth",
        description: "Validate API key for Zapier authentication test.",
        auth: true,
      },
      {
        method: "GET",
        path: "/api/v1/zapier/contacts",
        description:
          "Get participants for Zapier polling trigger. Filter with ?campaign_id=10.",
        auth: true,
      },
    ],
  },
  {
    title: "Lander",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/lander?campaign_id=123",
        description:
          "Get lander page configuration for a campaign. Returns template, header/footer text, background settings, brand info, and social URLs.",
        auth: true,
        response: `{ "success": true, "data": { "lander": { "template": "default", "header_text": "...", ... }, "brand": { "domain": "...", "logo_url": "..." }, "social_urls": [...] } }`,
      },
    ],
  },
  {
    title: "Referral Signups",
    endpoints: [
      {
        method: "POST",
        path: "/api/v1/signups/referral",
        description:
          "Record a conversion that came from a share link. Pass the link (or its code) and we track who referred whom and give the reward (coupon, cash, or custom message) when the goal is met.",
        auth: true,
        body: `{ "code": "https://www.referrals.com/t/AbC123...", "email": "newuser@example.com", "name": "New User" }`,
        response: `{ "success": true, "data": { "id": 55, "participant": { "id": 55, ... }, "share_url": "https://www.referrals.com/t/...", "reward": { "type": "coupon", "code": "SAVE20" } } }`,
      },
    ],
  },
  {
    title: "Sales",
    endpoints: [
      {
        method: "POST",
        path: "/api/v1/sales",
        description:
          "Tell us an order was paid and reward the referrer every time. The campaign's goal_type must be \"sale\". The buyer is matched by email, or send the share link as code. Each order_id counts once, so repeating a call is safe.",
        auth: true,
        body: `{ "campaign_id": 612, "order_id": "INV-1042", "email": "buyer@example.com", "amount": 120.00, "currency": "USD" }`,
        response: `{ "success": true, "data": { "order_id": "INV-1042", "duplicate": false, "referrer_id": 55, "reward_id": 903, "reward": { "type": "cash", "value": 25 } } }`,
      },
    ],
  },
  {
    title: "Site Check and Custom Domains",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/brands/:brandId/verify",
        description: "Get the snippet for the brand's homepage and whether we've found it.",
        auth: true,
      },
      {
        method: "POST",
        path: "/api/v1/brands/:brandId/verify",
        description:
          "Check the site now. If you've already verified the main site, brands on its subdomains are verified without a snippet.",
        auth: true,
      },
      {
        method: "GET",
        path: "/api/v1/brands/:brandId/domain",
        description: "See the brand's own address, whether it's live, and any DNS records still missing.",
        auth: true,
      },
      {
        method: "POST",
        path: "/api/v1/brands/:brandId/domain",
        description: "Connect the brand's own address. Returns the DNS record to add. Needs a paid, verified brand.",
        auth: true,
        body: `{ "domain": "acme.youragency.com" }`,
      },
      {
        method: "DELETE",
        path: "/api/v1/brands/:brandId/domain",
        description: "Disconnect the address.",
        auth: true,
      },
    ],
  },
  {
    title: "Referral Tracking API",
    endpoints: [
      {
        method: "GET",
        path: "/api/click?from=garagechannel.com&to=handyman.com",
        description:
          "Log a whole-domain referral click (used by referral.js, also POST via sendBeacon with a JSON body or query params). Resolves `from` to its own referral campaign and increments that campaign's click count. Public, rate-limited, and fails open so it never blocks navigation.",
        auth: false,
        response: `{ "ok": true, "campaignId": 16046, "participantId": 13720, "to": "handyman.com" }`,
      },
    ],
  },
  {
    title: "Billing",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/billing/plans",
        description: "List all available subscription plans (public endpoint).",
        auth: false,
      },
    ],
  },
];

const METHOD_STYLES: Record<string, string> = {
  GET: "border-emerald-200 bg-emerald-50 text-emerald-700",
  POST: "border-blue-200 bg-blue-50 text-blue-700",
  PUT: "border-amber-200 bg-amber-50 text-amber-700",
  DELETE: "border-red-200 bg-red-50 text-red-700",
};

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex gap-8">
        {/* Sidebar Navigation */}
        <nav className="hidden w-44 shrink-0 md:block">
          <div className="sticky top-32 space-y-1">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Sections
            </p>
            <a
              href="#base-url"
              className="block rounded-md px-2 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Base URL
            </a>
            <a
              href="#widget-embed"
              className="block rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              Widget Embed
            </a>
            <a
              href="#referral-tracker"
              className="block rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              Referral Tracker
            </a>
            {sections.map((section) => (
              <a
                key={section.title}
                href={`#${section.title.toLowerCase().replace(/\s+/g, "-")}`}
                className="block rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {section.title}
              </a>
            ))}
          </div>
        </nav>

        {/* Content */}
        <main className="min-w-0 flex-1 space-y-12">
          <div>
            <h1 className="font-heading text-2xl font-bold">API Reference</h1>
            <p className="mt-1 text-muted-foreground">
              Complete documentation for the Referrals.com REST API v1.
            </p>
          </div>

          {/* Base URL + Auth */}
          <section id="base-url">
            <h2 className="mb-4 border-b pb-2 font-heading text-xl font-semibold">
              Base URL &amp; Authentication
            </h2>
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                All API endpoints are available under two base URLs:
              </p>
              <div className="space-y-1.5">
                <CodeBlock code="https://referrals.com/api/v1" />
                <CodeBlock code="https://api.referrals.com/v1" />
              </div>
              <p className="text-muted-foreground">
                Both are identical — use whichever you prefer. Authenticate by
                including your API key in the <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">X-API-Key</code> header,
                or pass a JWT Bearer token from <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">POST /v1/auth/token</code>.
              </p>
              <CodeBlock
                code={`curl https://api.referrals.com/v1/members/profile \\
  -H "X-API-Key: ref_your_api_key_here"`}
              />
            </div>
          </section>

          {/* Widget embed */}
          <section id="widget-embed">
            <h2 className="mb-4 border-b pb-2 font-heading text-xl font-semibold">
              Widget Embed
            </h2>
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Add a referral widget to any website with a single script tag.
                Replace <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">123</code> with your campaign ID.
              </p>
              <CodeBlock
                code={`<div id="referrals-widget"></div>
<script src="https://referrals.com/widget.js?campaign=123" async></script>`}
              />
              <p className="text-muted-foreground">
                Or embed directly via iframe:
              </p>
              <CodeBlock
                code={`<iframe src="https://referrals.com/widget/123/embed"
  width="100%" height="560" style="border:0"
  allow="clipboard-write"></iframe>`}
              />
              <p className="text-muted-foreground">
                The widget supports three modes — <strong>embed</strong> (inline), <strong>popup</strong> (button + modal),
                and <strong>floating</strong> (corner bubble) — configured in your campaign&apos;s widget settings.
              </p>
            </div>
          </section>

          {/* Whole-domain referral tracker */}
          <section id="referral-tracker">
            <h2 className="mb-4 border-b pb-2 font-heading text-xl font-semibold">
              Referral Tracker (whole domain)
            </h2>
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Track referrals across an <strong>entire site</strong> with one script —
                no per-link edits. Add the tag to any page and set{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">data-domain</code>{" "}
                to the brand domain that should earn the credit (defaults to the current
                hostname).
              </p>
              <CodeBlock
                code={`<script src="https://www.referrals.com/referral.js"
  data-domain="garagechannel.com" async></script>`}
              />
              <p className="text-muted-foreground">
                On load it appends{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">?ref=&lt;data-domain&gt;</code>{" "}
                to every outbound link so the destination brand attributes the referral. On
                each outbound click it beacons{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">/api/click</code>,
                which logs the click against that domain&apos;s own referral campaign — so
                clicks <em>and</em> signups both show on its dashboard. Links go straight to
                the destination brand; no redirect hop.
              </p>
              <p className="text-muted-foreground">
                Prefer to build the link yourself? Link straight to the brand and pass the
                referrer as{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">ref</code>{" "}
                (attributes the signup, but won&apos;t log the click):
              </p>
              <CodeBlock code={`https://www.handyman.com/?ref=garagechannel.com`} />
            </div>
          </section>

          {sections.map((section) => (
            <section
              key={section.title}
              id={section.title.toLowerCase().replace(/\s+/g, "-")}
            >
              <h2 className="mb-4 border-b pb-2 font-heading text-xl font-semibold">
                {section.title}
              </h2>

              <div className="space-y-4">
                {section.endpoints.map((ep, idx) => (
                  <Card key={idx}>
                    <CardContent className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={cn(
                            "font-mono",
                            METHOD_STYLES[ep.method]
                          )}
                        >
                          {ep.method}
                        </Badge>
                        <code className="font-mono text-sm">{ep.path}</code>
                        {ep.auth && (
                          <Badge variant="secondary" className="text-[10px]">
                            Auth Required
                          </Badge>
                        )}
                      </div>

                      <p className="text-sm text-muted-foreground">
                        {ep.description}
                      </p>

                      {ep.body && (
                        <div>
                          <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
                            Request Body
                          </p>
                          <CodeBlock code={ep.body} />
                        </div>
                      )}

                      {ep.response && (
                        <div>
                          <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
                            Response
                          </p>
                          <CodeBlock code={ep.response} />
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}
