# Network referrals lookup timeout (2026-12-19)

Chad asked Joe for referrals on referrals.com at 6:53 PM UTC+8. Joe waited 12 seconds and returned “Couldn't reach referrals.com right now.” The site was up. The lookup behind `GET /api/v1/network/referrals` was slow.

## Cause

`member_campaigns` had no index on `url_id`. Every domain lookup scanned all 21,310 campaign rows. Most calls finished in under a second. This one ran past Joe’s 12-second limit. Joe 0.71.177 did not retry.

## Change

- Added live index `idx_member_campaigns_url_date` on `member_campaigns (url_id, date_added)`. After that, the same lookup uses the index and reads the matching rows only.
- Recorded that index in `prisma/schema.prisma`.
- `GET /api/v1/network/referrals` now selects only the campaign fields the response returns: id, name, publish, reward type, visits, signups.

The index is already on the live database. The route select ships with the next referrals.com deploy.

Joe 0.71.178 already waits longer and retries once. Later referral lookups the same evening succeeded.
