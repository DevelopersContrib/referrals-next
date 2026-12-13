# REF-FUNNEL — Daily click-to-payout referral check

**VNOC #66696** · Status: **done (code), pending review**

## Overview

A daily automated check that exercises every stage of the referral funnel —
from an initial refer-link click through attribution, signup, PayPal checkout,
activation/webhook processing, to the reward/payout record — without making
any live payments, writing to the database, or calling PayPal mutation APIs.

Two components run on a cron schedule:

1. **Unit / integration tests** (`src/lib/referral-funnel.test.ts`) — 19 tests
   covering every funnel stage with fully mocked Prisma and PayPal.
2. **Read-only production smoke** (`scripts/referral-funnel-smoke.ts`) — 8
   HTTP-only probes against the live site, plus optional read-only DB SELECTs.

Stages report one of three statuses:

| Status | Meaning |
|--------|---------|
| **PASS** | Stage verified — the endpoint responded as expected |
| **WARN** | Inconclusive — a Cloudflare bot challenge blocked the request; the stage was **not verified** |
| **FAIL** | The endpoint responded with an unexpected status or was unreachable |

## What each stage checks

| # | Stage | Test file covers | Smoke script covers | Why (what it protects) |
|---|-------|-----------------|--------------------|-----------------------|
| S1 | Refer link redirect (`/go/<domain>`) | `resolveGoDestination` logic, open-redirect blocking, network domain forwarding | GET `/go/<domain>` returns 302 | Broken refer links = zero referral traffic |
| S2 | Legacy refer link (`/go?url=&ref=`) | Same as S1 (shared `goReferralRedirect`) | GET `/go?url=&ref=` returns 302 with `rref=` param | Legacy widgets still drive traffic |
| S3 | Attribution cookie | `redirectWithReferralCookie` sets 30-day `ref`/`rref` cookie, SameSite for cross-site | Home page renders (200) | No cookie = lost attribution = no referral credit |
| S4 | Signup referral enrollment | `enrollMemberInSignupReferral` creates participant + invite URL | `/billing` responds (200 or auth redirect) | New members can't join the referral program |
| S5 | Checkout config | `paypalPlanNameFor` determinism, billing constants | `/api/billing/checkout-config?planId=2` returns 401 (API deployed) | The PayPal SDK button can't render if this endpoint is down |
| S6 | Subscription activation | `activatePaidSubscription` idempotency (already-processed), missing params rejection | Pricing page renders (200) | A paid subscriber's brand never goes live |
| S7 | Webhook processing | `logPayPalWebhook` persistence via upsert | `/api/billing/plans` responds | Missed webhooks = lost renewals and cancellations |
| S8 | Reward / payout record | `referrerShouldReceiveReward` threshold logic, `processReward` for coupon/cash/token | (Optional) DB counts for checkout events, webhooks, errors in last 7 days | Referrer never gets their reward |
| S9 | Entitlements | `daysLeftUntil`, `billingPeriod`, `renewalExtensionDays` | — | Member/brand shown as unpaid when they're paid |

## B4 — Referral checkout status

**B4** refers to the production checkout verification milestone from
`docs/b4-prod-checkout-checklist.md`. The B4 items on `main` are:

- B1–B3, B5, B7, B9, B11–B15: code on `main` (commit `9c55a14` / `19a3fbf`)
- B4 code (stored plan reuse, ACTIVE only, fallback redirect): on `main`

**What the automated smoke can confirm:**

When the checkout-config endpoint (`/api/billing/checkout-config`) responds
with HTTP 401 for anonymous requests, that confirms the API route is
**deployed and responding**. This tells us the server is processing billing
requests and the route did not regress.

**What the automated smoke CANNOT confirm (B4 end-to-end):**

A 401 on checkout-config does NOT mean the referral checkout works end-to-end.
**B4 end-to-end is NOT confirmed** until the manual $9 test purchase described
in `docs/b4-prod-checkout-checklist.md` is completed. The automated check
cannot:

- Complete a real PayPal checkout flow
- Verify the PayPal subscription becomes ACTIVE
- Confirm the brand flips from Private → Live
- Check that `member_payment`, `url_plan`, `member_urls.plan_expiry` rows are written

**Manual step for full B4 verification:** Maida completes one $9 purchase per
the checklist in `docs/b4-prod-checkout-checklist.md`, then Lee/Ronan runs
`npx tsx scripts/billing-checkout-health.ts --since 1h` to confirm the
purchase was recorded without errors.

## Cloudflare bot challenge (WARN stages)

The production site (`www.referrals.com`) is behind Cloudflare with bot
challenge enabled. When the smoke script (or any automated HTTP client) hits
a challenged route, Cloudflare returns `403` with a `cf-mitigated: challenge`
header. The smoke script reports these as **WARN / INCONCLUSIVE** — the stage
was not verified, but the 403 is from Cloudflare's WAF, not from the
application code.

**GitHub Actions runners will also be challenged.** GitHub's runner IP ranges
are well-known and are classified as automated traffic by Cloudflare.

**To fix (human action required):**

Add a **Cloudflare WAF skip rule** that bypasses the managed challenge for
requests matching the smoke script's User-Agent header:

- **Rule name:** `referral-funnel-smoke-bypass`
- **Match:** `http.user_agent contains "referral-funnel-smoke/1.0"`
- **Action:** Skip — Managed Challenge
- **Where:** Cloudflare Dashboard → Security → WAF → Custom Rules

This must be configured by a Cloudflare account admin. The rule does not
weaken security for real visitors; it only skips the JS challenge for requests
carrying the specific smoke User-Agent.

Alternatively, if a custom header is preferred:

- Add a secret header value (e.g. `X-Smoke-Token: <random>`) to the smoke
  script and match on that in the WAF rule. Store the token as a GitHub
  Actions secret `SMOKE_CF_TOKEN`.

## How to run locally

```bash
# Unit / integration tests (no env vars needed)
pnpm vitest run src/lib/referral-funnel.test.ts

# Read-only production smoke (no env vars needed for HTTP checks)
npx tsx scripts/referral-funnel-smoke.ts

# With optional DB read-only counts:
DATABASE_URL="mysql://..." npx tsx scripts/referral-funnel-smoke.ts

# Against a different base URL (e.g. staging):
npx tsx scripts/referral-funnel-smoke.ts --base-url https://staging.referrals.com
```

## How to read the daily result

1. Go to **Actions → "Daily referral funnel check"** in GitHub.
2. Each run has two jobs: **Funnel unit tests** and **Read-only production smoke**.
3. Click **Summary** to see per-stage pass/warn/fail tables.
4. The smoke job includes a **B4 status** verdict at the bottom.
5. Any **⚠️ WARN** stages mean Cloudflare blocked the probe — see the
   Cloudflare section above for the fix.

The workflow runs at 08:00 UTC daily and can also be triggered manually via
**workflow_dispatch**.

## Secrets (all optional)

| Secret | Used by | Purpose |
|--------|---------|---------|
| `DATABASE_URL` | Smoke script (S8) | Read-only MySQL connection for SELECT counts. Without it, S8 is skipped. |

No PayPal secrets are used. No Vercel env vars are changed.

## What is NOT covered (requires live payment)

The following cannot be verified without a real payment and are out of scope
for this automated check:

1. **End-to-end PayPal subscription creation** — would require calling
   `createSubscription()` which writes to PayPal
2. **PayPal webhook delivery** — depends on PayPal sending a real event
3. **Brand going live after payment** — requires `activatePaidSubscription`
   to run against a real subscription id
4. **Renewal extension** — requires a real PAYMENT.SALE.COMPLETED webhook
5. **Cancellation** — requires a real BILLING.SUBSCRIPTION.CANCELLED webhook
6. **VNOC attribution posting** — `postVnocAttribution` is a fire-and-forget
   side effect of activation

## Safety guarantees

- **No PayPal writes**: The smoke script never calls any PayPal mutation API.
  `resolvePaypalPlanId` is NOT called (it can auto-create plans).
- **No DB writes**: The smoke script only does HTTP GETs and (optionally)
  read-only SELECT queries. No INSERT/UPDATE/DELETE.
- **No click recording**: The smoke uses a non-existent domain
  (`example-test-domain.com`) for `/go/` checks. The `/api/click` endpoint
  (which writes to `participants_share`) is never called.
- **No production env changes**: No `.env` files committed, no Vercel env
  modifications.
