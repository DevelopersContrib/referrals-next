/**
 * Offline smoke: VNOC network brands can only be added by a platform admin.
 *
 *   npx tsx scripts/smoke-vnoc-brand-claim.ts
 */
import { readFileSync } from "fs";
import { join } from "path";
import {
  VNOC_BRAND_RESERVED_CODE,
  domainClaimKeys,
  isPlatformNetworkHost,
  memberMayClaimBrandDomain,
} from "../src/lib/vnoc-brand-claim";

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

async function main() {
  console.log("\n=== VNOC brand claim smoke (offline) ===\n");

  const keys = domainClaimKeys("https://www.Handyman.com/x");
  if (keys[0] !== "handyman.com" || keys[1] !== "www.handyman.com") {
    fail(`domainClaimKeys unexpected: ${JSON.stringify(keys)}`);
  }
  pass("domainClaimKeys strips www/protocol");

  const blocked = await memberMayClaimBrandDomain(
    { domain: "handyman.com", isAdmin: false },
    {
      registryLookup: async () => ({ matched: true }),
      localVnocExists: async () => false,
    },
  );
  if (blocked.ok || blocked.code !== VNOC_BRAND_RESERVED_CODE) {
    fail("members must be blocked from VNOC registry domains");
  }
  if (!blocked.ok && !/admin privileges/i.test(blocked.message)) {
    fail(`blocked message should mention admin privileges: ${blocked.message}`);
  }
  pass("members cannot claim a VNOC registry domain");

  const lookupDown = await memberMayClaimBrandDomain(
    { domain: "handyman.com", isAdmin: false },
    {
      registryLookup: async () => ({ matched: false, unreachable: true }),
      localVnocExists: async () => false,
    },
  );
  if (lookupDown.ok) fail("members must be blocked when VNOC lookup is unreachable");
  pass("members are blocked when VNOC lookup fails");

  const adminOk = await memberMayClaimBrandDomain(
    { domain: "handyman.com", isAdmin: true },
    {
      registryLookup: async () => ({ matched: true }),
      localVnocExists: async () => true,
    },
  );
  if (!adminOk.ok) fail("admins must still be able to add network brands");
  pass("admins can add network brands");

  if (!isPlatformNetworkHost("www.referrals.com")) {
    fail("referrals.com must be treated as a platform network host");
  }
  const referralsBlocked = await memberMayClaimBrandDomain(
    { domain: "referrals.com", isAdmin: false },
    {
      registryLookup: async () => ({ matched: false }),
      localVnocExists: async () => false,
    },
  );
  if (referralsBlocked.ok) fail("external members must not add referrals.com");
  pass("external members cannot add referrals.com");

  const guarded = [
    "src/app/api/brands/route.ts",
    "src/app/api/v1/brands/route.ts",
    "src/app/api/brands/analyze/route.ts",
    "src/app/api/brands/[brandId]/route.ts",
    "src/app/api/v1/brands/[brandId]/route.ts",
    "src/lib/analysis/orchestrator.ts",
  ];
  for (const file of guarded) {
    const src = readRepoFile(file);
    if (!src.includes("vnocBrandClaimGuard") && !src.includes("assertMemberMayClaimBrandDomain")) {
      fail(`${file} must guard VNOC brand claims`);
    }
    pass(`${file} guards VNOC claims`);
  }

  const runner = readRepoFile("src/lib/analysis/registry.ts");
  if (!runner.includes("memberIdIsPlatformAdmin")) {
    fail("vnoc analysis runner must not stamp in_vnoc for non-admins");
  }
  pass("vnoc runner stamps network brands for admins only");

  const claimSrc = readRepoFile("src/lib/vnoc-brand-claim.ts");
  if (!claimSrc.includes("is_team")) {
    fail("VNOC claim must allow team members as well as admins");
  }
  pass("VNOC claim allows is_admin or is_team");

  const adminCreate = readRepoFile("src/app/api/admin/brands/route.ts");
  if (adminCreate.includes("vnocBrandClaimGuard")) {
    fail("admin brand create must not be blocked by the member VNOC guard");
  }
  pass("admin brand create stays unblocked");

  const networkCreate = readRepoFile("src/lib/network-campaign.ts");
  if (networkCreate.includes("member_urls.deleteMany")) {
    fail("findOrCreateVnocBrand must not delete duplicate brand rows");
  }
  pass("network brand create does not delete member_urls rows");

  console.log("\nAll VNOC brand-claim checks passed.\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
