-- Site-ownership snippet. Existing brands are grandfathered as verified.
ALTER TABLE member_urls
  ADD COLUMN domain_verify_token VARCHAR(64) NULL,
  ADD COLUMN domain_verified_at DATETIME NULL;

UPDATE member_urls
   SET domain_verified_at = COALESCE(date_added, NOW())
 WHERE domain_verified_at IS NULL;
