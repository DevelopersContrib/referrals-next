# MORT-01: Add mortgage-network brands to Referrals.com

**Task:** VNOC #66783  
**Status:** done (code) / pending Maida data step  
**Branch:** `ronan.dev/mort-01-mortgage-brands`

---

## Investigation findings

### Why mortgage brands were missing

`POST /api/v1/network/campaigns` returns `404 { found:false, reason:"no VNOC brand" }` for
mortgage-network domains like **mortgagerefi.com** and **mortgageiq.com**.

**Root cause:** `findVnocBrand()` in `src/lib/network-campaign.ts` only matches `member_urls`
rows where `vnoc_id IS NOT NULL`. No code in referrals-next ever writes `vnoc_id` — the existing
VNOC brand rows were loaded directly into the database during the original import. Any domain
added to the VNOC portfolio after that import has no `member_urls` row, so it gets
"no VNOC brand" even though it is a valid VNOC domain.

### How brands work in this codebase

| Concept | Implementation |
|---|---|
| Brand | A `member_urls` row (id, url, domain, slug, member_id, vnoc_id, in_vnoc, referral_campaign_id) |
| VNOC brand | `member_urls` row with `vnoc_id IS NOT NULL` and/or `in_vnoc = true` |
| Brand page | `/p/{slug}` — public page, requires a public campaign |
| Brand widget | `widget.js?campaign={id}` — embeddable iframe widget for a campaign |
| Refer link | `https://www.referrals.com/go?ref={domain}&url={destination}` — credits domain as referrer |
| /go/{domain} | Short form refer link, credits domain and lands on /signup |
| Domain referrer | Synthetic `campaign_participants` row for domain-to-domain referrals |
| Network clone | Static NETWORK_SITES entries (referrals.net, referralprogram.com) served by proxy.ts |

### Refer link attribution flow

1. Visitor clicks `referrals.com/go?ref=mortgagerefi.com&url=...`
2. `goReferralRedirect()` looks up the brand's `referral_campaign_id`
3. `getOrCreateDomainReferrer()` creates a synthetic participant for mortgagerefi.com
4. Visitor is 302'd to destination with `?rref={participantId}` and a 30-day `rref` cookie
5. On signup, the rref cookie attributes the conversion to mortgagerefi.com

---

## What the PR changes

### 1. VNOC external API client (`src/lib/vnoc-external-api.ts`)

New module that calls `GET {VNOC_API_URL}/api/v1/mcp/domains/truth?domain=` with
`x-api-key: {VNOC_EXTERNAL_API_KEY}` to verify a domain is in the VNOC portfolio. Returns
the VNOC domain ID if found.

### 2. Auto-add VNOC brands (`src/lib/network-campaign.ts`)

`findOrCreateVnocBrand()` replaces the old `findVnocBrand()` lookup in `createNetworkCampaign()`:

- First checks for an existing `member_urls` row with `vnoc_id IS NOT NULL`
- If not found, calls the VNOC external API
- If VNOC confirms the domain, auto-creates a `member_urls` row with `vnoc_id`, `in_vnoc=true`,
  and the same `member_id` as existing VNOC brands
- Then proceeds to create the campaign as before

### 3. Refer link builder (`src/lib/refer-links.ts`)

Exported utilities for building proper refer links:

- `buildReferLink(domain, destination?)` — `/go?ref={domain}&url={dest}`
- `buildSignupReferLink(domain)` — `/go?ref={domain}&url=.../signup?via={domain}`
- `buildGoReferLink(domain)` — `/go/{domain}`
- `isReferLink(url)` — validates a URL is a proper referrals.com refer link
- `isVnocAffiliateTracker(url)` — detects `go.vnoc.com/r` links (which must NOT be used)

### 4. Idempotent brand-add script (`scripts/add-mortgage-brands.ts`)

Dry-run by default script that upserts all 28 mortgage-network brand rows into `member_urls`.
Data file: `scripts/data/mortgage-network-brands.json`.

### 5. Tests

- `src/lib/refer-links.test.ts` — 15 tests for refer link building and validation
- `src/lib/network-campaign.test.ts` — 9 existing + 3 new tests for VNOC auto-add path

---

## Per-domain review (28 names)

| # | Domain | Status | Notes |
|---|---|---|---|
| 1 | mortgagerefi.com | will be added by script | Core — priority brand |
| 2 | mortgageiq.com | will be added by script | Core — priority brand |
| 3 | mortgagecam.com | will be added by script | Mortgage campaign tools |
| 4 | mortgagecash.com | will be added by script | Cash-out mortgage options |
| 5 | mortgagechain.com | will be added by script | Streamlined mortgage services |
| 6 | mortgagecode.com | will be added by script | Mortgage technology |
| 7 | mortgagecoin.com | will be added by script | Mortgage finance innovations |
| 8 | mortgageconcierge.com | will be added by script | Concierge mortgage services |
| 9 | mortgagedeck.com | will be added by script | Compare mortgage deals |
| 10 | mortgagedollars.com | will be added by script | Save on mortgage costs |
| 11 | mortgagegeeks.com | will be added by script | Expert mortgage analysis |
| 12 | mortgageloop.com | will be added by script | Mortgage network loop |
| 13 | mortgagemanagement.com | will be added by script | Mortgage management services |
| 14 | mortgagepanel.com | will be added by script | Compare mortgage panels |
| 15 | mortgagepawn.com | will be added by script | Explore mortgage options |
| 16 | mortgagepoll.com | will be added by script | Mortgage market insights |
| 17 | mortgageref.com | will be added by script | Mortgage referral services |
| 18 | mortgagerepay.com | will be added by script | Mortgage repayment tools |
| 19 | mortgagesuite.com | will be added by script | Complete mortgage suite |
| 20 | mortgagesurvey.com | will be added by script | Mortgage market surveys |
| 21 | mortgagetax.com | will be added by script | Mortgage tax benefits |
| 22 | mortgagetaxes.com | will be added by script | Mortgage tax guidance |
| 23 | mortgagetop.com | will be added by script | Top mortgage rates |
| 24 | mortgagetricks.com | will be added by script | Mortgage tips and tricks |
| 25 | mortgagevault.com | will be added by script | Secure mortgage resources |
| 26 | mortgageventures.com | will be added by script | Mortgage ventures |
| 27 | estatemortgages.com | will be added by script | Estate mortgage solutions |
| 28 | propertymortgage.net | will be added by script | Property mortgage services |

All 28 domains are included. None were skipped — they are all mortgage-network portfolio names
with valid brand potential. If any domain turns out not to be in the VNOC portfolio when the
script runs, the script will note it (vnoc_id=unknown) and still create the row with
`in_vnoc=true` and `vnoc_id=null` — the auto-add API path will then fill in the vnoc_id on
first campaign creation if the VNOC API confirms it later.

---

## Steps for Maida (after merge)

### 1. Set environment variables on Vercel

Add these env vars to the Referrals.com Vercel project (Production environment).
Do NOT put the actual values here — Maida knows the values:

| Env var | Description |
|---|---|
| `VNOC_API_URL` | VNOC API base URL (e.g. `https://api.vnoc.com`) |
| `VNOC_EXTERNAL_API_KEY` | The API key for VNOC's MCP domains/truth endpoint |

These are needed by the auto-add feature so that `POST /api/v1/network/campaigns` can
automatically create brand rows for new VNOC domains.

### 2. Run the brand-add script

```bash
# Dry run first (no writes):
DATABASE_URL="<production mysql url>" pnpm tsx scripts/add-mortgage-brands.ts

# Review the output, then apply:
DATABASE_URL="<production mysql url>" pnpm tsx scripts/add-mortgage-brands.ts --apply
```

Optionally, also set `VNOC_API_URL` and `VNOC_EXTERNAL_API_KEY` in the shell environment
so the script can look up each domain's VNOC domain ID and populate `vnoc_id`.

The script is idempotent — safe to re-run. It will skip domains that already exist.

### 3. Create campaigns for priority brands

After the script creates the brand rows, use the network campaign API (or Joe in VNOC)
to create the primary referral campaign for the core brands:

```bash
curl -X POST https://www.referrals.com/api/v1/network/campaigns \
  -H "Content-Type: application/json" \
  -H "x-api-key: $NETWORK_WRITE_KEY" \
  -d '{"domain":"mortgagerefi.com","brand":"MortgageRefi.com","offer":"Refer friends to compare mortgage refinancing options and earn rewards."}'
```

Repeat for mortgageiq.com and other brands as needed.

---

## Smoke-test checklist

For at least one live mortgage host (e.g. mortgagerefi.com):

- [ ] **Brand exists in DB:** `SELECT id, domain, vnoc_id, referral_campaign_id FROM member_urls WHERE domain = 'mortgagerefi.com'` returns a row with `vnoc_id IS NOT NULL`
- [ ] **Campaign created:** `POST /api/v1/network/campaigns` with `domain=mortgagerefi.com` returns `{ ok: true, created: true, campaign_id: N, referral_link_format: "https://www.referrals.com/go?ref=mortgagerefi.com&url=" }`
- [ ] **Refer link works:** Visit `https://www.referrals.com/go?ref=mortgagerefi.com&url=https://www.referrals.com/signup` → 302 redirects to signup with `?rref=` and `rref` cookie set
- [ ] **Widget loads:** `https://www.referrals.com/widget/{campaign_id}/embed` renders the widget
- [ ] **Refer link is NOT a go.vnoc.com/r link:** The referral_link_format uses `referrals.com/go?ref=`, not `go.vnoc.com/r`
- [ ] **Brand page resolves:** `https://www.referrals.com/p/mortgagerefi-com` shows the brand page (after campaign is public)
