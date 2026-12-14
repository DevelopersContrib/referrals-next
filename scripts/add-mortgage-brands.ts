#!/usr/bin/env tsx
/**
 * MORT-01: Upsert mortgage-network brand rows into member_urls.
 *
 * Idempotent, dry-run by default. Pass --apply to actually write.
 *
 * Env required: DATABASE_URL (the Referrals production MySQL).
 * Optional: VNOC_API_URL + VNOC_EXTERNAL_API_KEY (to look up VNOC domain IDs).
 *
 * Usage:
 *   pnpm tsx scripts/add-mortgage-brands.ts            # dry-run
 *   pnpm tsx scripts/add-mortgage-brands.ts --apply     # write to DB
 */
import { slugifyDomain } from "../src/lib/brand-slug";
import { findVnocOwnerMemberId } from "../src/lib/network-campaign";
import { prisma } from "../src/lib/prisma";
import { lookupVnocExternalApi } from "../src/lib/vnoc-external-api";
import brands from "./data/mortgage-network-brands.json";

const dryRun = !process.argv.includes("--apply");

interface BrandEntry {
  domain: string;
  brand: string;
  offer: string;
}

async function main() {
  console.log(`\n=== MORT-01: Add mortgage-network brands ===`);
  console.log(`Mode: ${dryRun ? "DRY RUN (pass --apply to write)" : "APPLY"}\n`);

  const ownerId = await findVnocOwnerMemberId();
  if (ownerId == null) {
    console.error("ERROR: No existing VNOC brand owner found in member_urls. Cannot proceed.");
    process.exit(1);
  }
  console.log(`VNOC owner member_id: ${ownerId}\n`);

  const results: { domain: string; status: string; brand_id?: number; vnoc_id?: number | null }[] = [];

  for (const entry of brands as BrandEntry[]) {
    const { domain, brand } = entry;

    const existing = await prisma.member_urls.findFirst({
      where: { OR: [{ domain }, { domain: `www.${domain}` }] },
      orderBy: { id: "asc" },
      select: { id: true, vnoc_id: true, in_vnoc: true, referral_campaign_id: true },
    });

    if (existing && existing.vnoc_id != null) {
      console.log(`  ✓ ${domain} — already exists (id=${existing.id}, vnoc_id=${existing.vnoc_id})`);
      results.push({ domain, status: "existing", brand_id: existing.id, vnoc_id: existing.vnoc_id });
      continue;
    }

    const { vnocDomainId: vnocId } = await lookupVnocExternalApi(domain);
    const slug = slugifyDomain(domain);

    if (existing && existing.vnoc_id == null) {
      if (dryRun) {
        console.log(`  ~ ${domain} — row exists (id=${existing.id}) but vnoc_id is null; would update vnoc_id=${vnocId ?? "unknown"}`);
        results.push({ domain, status: "would update vnoc_id", brand_id: existing.id, vnoc_id: vnocId });
      } else {
        await prisma.member_urls.update({
          where: { id: existing.id },
          data: {
            vnoc_id: vnocId,
            in_vnoc: true,
          },
        });
        console.log(`  ✓ ${domain} — updated vnoc_id=${vnocId} on existing row (id=${existing.id})`);
        results.push({ domain, status: "updated", brand_id: existing.id, vnoc_id: vnocId });
      }
      continue;
    }

    if (dryRun) {
      console.log(`  + ${domain} — would create (vnoc_id=${vnocId ?? "unknown"}, owner=${ownerId})`);
      results.push({ domain, status: "would create", vnoc_id: vnocId });
    } else {
      const row = await prisma.member_urls.create({
        data: {
          url: `https://${domain}`,
          domain,
          slug,
          member_id: ownerId,
          vnoc_id: vnocId,
          in_vnoc: true,
          description: `${brand} — mortgage network brand`,
        },
      });
      console.log(`  ✓ ${domain} — created (id=${row.id}, vnoc_id=${vnocId})`);
      results.push({ domain, status: "created", brand_id: row.id, vnoc_id: vnocId });
    }
  }

  console.log(`\n--- Summary ---`);
  console.log(`Total domains: ${results.length}`);
  console.log(`Existing: ${results.filter((r) => r.status === "existing").length}`);
  console.log(`Created/Would create: ${results.filter((r) => r.status.includes("create")).length}`);
  console.log(`Updated/Would update: ${results.filter((r) => r.status.includes("update")).length}`);
  if (dryRun) {
    console.log(`\nThis was a DRY RUN. Run with --apply to write changes.`);
  }
  console.log();

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
