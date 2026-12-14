-- vnoc_id is only for domains in the VNOC platform.
-- External (customer) brands must be NULL, never 0 or a copied platform id.
-- MySQL UNIQUE allows many NULLs, so customer brands are unaffected.

-- Legacy sentinel: 0 is not a VNOC platform id.
UPDATE member_urls SET vnoc_id = NULL WHERE vnoc_id = 0;

-- Keep the oldest referrals.com VNOC row (id 40397). Later copies lose the id.
UPDATE member_urls
   SET vnoc_id = NULL
 WHERE id IN (40563, 40564)
   AND vnoc_id = 439
   AND referral_campaign_id IS NULL;

-- One member_urls row per VNOC platform id.
ALTER TABLE member_urls ADD UNIQUE INDEX uniq_member_urls_vnoc_id (vnoc_id);
