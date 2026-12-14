/**
 * Dry-run script: list DB subscription agreement IDs that PayPal no longer
 * recognises (404 RESOURCE_NOT_FOUND).
 *
 * Usage:
 *   npx tsx scripts/list-orphan-subscriptions.ts           # dry-run (default)
 *   DRY_RUN=false npx tsx scripts/list-orphan-subscriptions.ts  # mark them cancelled
 *
 * Requires PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, and DATABASE_URL in the
 * environment (or .env.local). Never writes to PayPal.
 */

import "dotenv/config";

async function main() {
  const dryRun = process.env.DRY_RUN !== "false";
  const { prisma } = await import("../src/lib/prisma");
  const { getSubscription } = await import("../src/lib/paypal");

  const rows = await prisma.member_plan.findMany({
    where: { paypal_agreement_id: { not: null }, agreement_cancel: null },
    select: { id: true, paypal_agreement_id: true, member_id: true },
  });

  const agreementIds = [
    ...new Set(
      rows
        .map((r) => r.paypal_agreement_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  console.log(`Checking ${agreementIds.length} active agreement(s)…\n`);

  const orphans: string[] = [];

  for (const agreementId of agreementIds) {
    try {
      const sub = await getSubscription(agreementId);
      if (sub._notFound) {
        orphans.push(agreementId);
        const affected = rows.filter(
          (r) => r.paypal_agreement_id === agreementId,
        );
        console.log(
          `  NOT FOUND  ${agreementId}  (member_plan rows: ${affected.map((r) => r.id).join(", ")})`,
        );
      }
    } catch (err) {
      console.error(`  ERROR      ${agreementId}  ${err}`);
    }
  }

  console.log(`\n${orphans.length} orphan(s) found out of ${agreementIds.length} checked.`);

  if (orphans.length > 0 && !dryRun) {
    console.log("\nMarking orphans as cancelled in DB…");
    const nowIso = new Date().toISOString();
    for (const agreementId of orphans) {
      await prisma.member_plan.updateMany({
        where: { paypal_agreement_id: agreementId, agreement_cancel: null },
        data: { agreement_cancel: `notfound:${nowIso}` },
      });
      await prisma.url_plan.updateMany({
        where: { paypal_agreement_id: agreementId, agreement_cancel: null },
        data: { agreement_cancel: `notfound:${nowIso}` },
      });
      console.log(`  Marked ${agreementId}`);
    }
    console.log("Done.");
  } else if (orphans.length > 0) {
    console.log(
      "\nDry run — no changes made. Set DRY_RUN=false to mark them.",
    );
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
