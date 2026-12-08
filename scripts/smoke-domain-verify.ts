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
  if (!onboarding.includes("SiteVerifyCard")) {
    fail("onboarding results must show SiteVerifyCard");
  }
  pass("onboarding shows the header-snippet step");

  const launch = readRepoFile("src/app/api/brands/analyze/[jobId]/launch/route.ts");
  if (!launch.includes("isBrandDomainVerified") || !launch.includes("DOMAIN_UNVERIFIED") && !launch.includes("domainUnverifiedResponse")) {
    fail("onboarding launch must require domain verification");
  }
  pass("onboarding launch requires verification");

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
