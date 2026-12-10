# Joe can't create referral campaigns for new VNOC domains ("not_vnoc")

**Seen 12-10 (CoCEO's 12-09 run, mortgage vertical).** `POST /api/v1/network/campaigns` returns
`404 { found:false, reason:"no VNOC brand" }` for **mortgagerefi.com** and **mortgageiq.com**.

## Why

`findVnocBrand` (`src/lib/network-campaign.ts`) only accepts a `member_urls` row where `domain` matches and
`vnoc_id` is not null. **No code in referrals-next ever writes `vnoc_id`.** The existing VNOC brand rows were loaded
straight into the database. So any domain that went live in VNOC after that load gets "no VNOC brand", even
though it is a VNOC domain:

| domain | VNOC domain_id |
|---|---|
| mortgagerefi.com | 16537 |
| mortgageiq.com | 20599 |

(VNOC `GET https://api.vnoc.com/api/v1/mcp/domains/truth?domain=…`, x-api-key VNOC_EXTERNAL_API_KEY.)

## Fix (Referrals side)

When `findVnocBrand` finds nothing, check VNOC before saying "no VNOC brand":

1. Look up the domain in VNOC server-side with `GET {VNOC_API_URL}/api/v1/mcp/domains/truth?domain=<domain>`, header
   `x-api-key: VNOC_EXTERNAL_API_KEY`. Use exactly these two env names. Neither is set on Referrals' Vercel production yet
   (checked 12-10); Maida adds them: `VNOC_API_URL=https://api.vnoc.com`, and `VNOC_EXTERNAL_API_KEY` = the same
   value app.vnoc.com uses. VNOC's MCP routes accept only that one key. If either is missing, log it and return
   'no VNOC brand' as today.
2. If VNOC has it (a numeric domain id):
   - Create the `member_urls` row: `domain`, `vnoc_id = <VNOC domain id>`, `in_vnoc = true`, brand name = the `brand`
     sent in the request.
   - Use the **same owner `member_id` as the existing VNOC brand rows**. Look it up; don't hard-code a guess.
   - Then continue as today: create or return the primary campaign, with the reward = network default (5 ADAO).
3. If VNOC doesn't have it, or VNOC can't be reached: keep today's answer, `404 { found:false, reason:"no VNOC brand" }`.
   Never create a row for a domain VNOC doesn't confirm.
4. If two requests race, the existing `referral_campaign_id` lock already prevents duplicate campaigns. The new
   `member_urls` insert must also not duplicate: re-check inside the transaction.

Don't change: the auth (NETWORK_WRITE_KEY), the response shape, MRR's exclusion of VNOC brands
(`vnoc_id IS NULL`), or anything for non-network brands.

## Test

1. Unit test (`network-campaign.test.ts`): a domain with no row plus a VNOC "found" answer creates a row with
   `vnoc_id` and a campaign. A VNOC "not found" answer gives "no VNOC brand" and creates no row.
2. Live, after deploy: Joe `create_referral_campaign` for mortgagerefi.com ("MortgageRefi.com") and mortgageiq.com
   ("MortgageIQ.com") returns created, with a referral link.

## Prompt for Cursor

> In referrals-next, `POST /api/v1/network/campaigns` returns "no VNOC brand" for VNOC domains added after the
> original import (e.g. mortgagerefi.com, VNOC id 16537; mortgageiq.com, VNOC id 20599), because nothing ever writes
> `member_urls.vnoc_id`.
>
> In `src/lib/network-campaign.ts`: when `findVnocBrand` finds no row, look the domain up in VNOC
> (`GET {VNOC_API_URL}/api/v1/mcp/domains/truth?domain=`, header `x-api-key: process.env.VNOC_EXTERNAL_API_KEY`; both env vars must be set on Vercel production). If VNOC returns a
> domain id, create the `member_urls` row (`domain`, `vnoc_id`, `in_vnoc=true`, brand from the request, owner
> `member_id` = the same one the existing VNOC brand rows use), inside the same transaction with a re-check, then
> continue to create/return the campaign as today. If VNOC says no or can't be reached, keep returning
> `404 { found:false, reason:"no VNOC brand" }` and create nothing.
>
> Don't change auth, the response shape, MRR's `vnoc_id IS NULL` exclusion, or non-network brands. Add unit tests for
> both paths.
