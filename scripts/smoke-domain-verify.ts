/**
 * Offline smoke: header-snippet site verification in onboarding.
 *
 *   npx tsx scripts/smoke-domain-verify.ts
 */
import { readFileSync } from "fs";
import { join } from "path";
import {
  htmlContainsVerifyToken,
  verificationMetaTag,
  verificationSnippet,
} from "../src/lib/domain-verify-snippet";

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

function pass(msg: string) {
  console.log(`OK: ${msg}`);
}

function readRepoFile(relPath: string): string {
  return readFileSync(join(process.cwd(), relPath), "utf8");
}

function main() {
  console.log("\n=== Domain verify smoke (offline) ===\n");

  const token = "a".repeat(32);
  if (!htmlContainsVerifyToken(`<head>${verificationSnippet(token)}</head>`, token)) {
    fail("script snippet must be detected");
  }
  pass("script snippet is detected");

  if (!htmlContainsVerifyToken(verificationMetaTag(token), token)) {
    fail("meta tag must be detected");
  }
  pass("meta tag is detected");

  if (htmlContainsVerifyToken("<html></html>", token)) {
    fail("empty page must not verify");
  }
  pass("empty page is rejected");

  const onboarding = readRepoFile("src/components/onboarding/brand-results.tsx");
  if (onboarding.includes("Verify your site first")) {
    fail("onboarding must let people build a private campaign before the site check");
  }
  pass("onboarding builds a private campaign without the snippet");

  const campaignPage = readRepoFile(
    "src/app/(dashboard)/brands/[brandId]/campaigns/[campaignId]/page.tsx",
  );
  if (!campaignPage.includes("CampaignVerifyStep")) {
    fail("campaign page must show the site check");
  }
  pass("campaign page shows the header-snippet step");

  const launch = readRepoFile("src/app/api/brands/analyze/[jobId]/launch/route.ts");
  if (!launch.includes("isBrandDomainVerified") || !launch.includes("DOMAIN_UNVERIFIED") && !launch.includes("domainUnverifiedResponse")) {
    fail("launching publicly must require domain verification");
  }
  if (!launch.includes("paid && verified")) {
    fail("launch must only default to public when the site is verified");
  }
  pass("launching publicly requires verification");

  const publish = readRepoFile("src/app/api/campaigns/[campaignId]/publish/route.ts");
  if (!publish.includes("denyIfBrandDomainUnverified")) {
    fail("publish must require domain verification");
  }
  const live = readRepoFile("src/lib/campaign-live.ts");
  if (!live.includes("domain_unverified")) {
    fail("paying must not publish an unverified site");
  }
  pass("publish and pay-to-publish require verification");

  const goLive = readRepoFile("src/app/api/campaigns/[campaignId]/go-live/route.ts");
  if (!goLive.includes("isBrandDomainVerified")) {
    fail("go-live must require domain verification");
  }
  pass("go-live requires verification");

  const publicJs = readRepoFile("public/v.js");
  if (!publicJs.includes("Referrals.com")) {
    fail("public/v.js must exist");
  }
  pass("public/v.js is present");

  console.log("\nAll domain-verify checks passed.\n");
}

main();
