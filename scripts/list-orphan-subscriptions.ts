/**
 * Audit DB subscription agreement IDs that PayPal no longer recognises
 * (404 RESOURCE_NOT_FOUND), and optionally mark them cancelled in the DB via
 * `syncPaypalAgreement`.
 *
 * Defaults to dry-run (no DB writes). Set DRY_RUN=false to reconcile orphans
 * through `syncPaypalAgreement`:
 *   DRY_RUN=false npx tsx scripts/list-orphan-subscriptions.ts
 *
 * Requires PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, and DATABASE_URL in the
 * environment (or .env.local). Never writes to PayPal.
 */

import "dotenv/config";
import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export async function markOrphanAgreements(
  orphans: string[],
  syncAgreement: (
    agreementId: string,
  ) => Promise<{ status: string | null; markedCancelled: boolean }>,
  log: (msg: string) => void = console.log,
  logError: (msg: string) => void = console.error,
): Promise<{ marked: number; skipped: number; failed: number }> {
  let marked = 0;
  let skipped = 0;
  let failed = 0;
  for (const agreementId of orphans) {
    try {
      const result = await syncAgreement(agreementId);
      if (result.markedCancelled) {
        marked++;
        log(`  Marked ${agreementId} (${result.status ?? "unknown"})`);
      } else if (!result.status) {
        failed++;
        logError(
          `  FAILED  ${agreementId} (inconclusive PayPal response; still active in DB)`,
        );
      } else {
        skipped++;
        log(`  Skipped ${agreementId} (status=${result.status})`);
      }
    } catch (err) {
      failed++;
      logError(`  FAILED  ${agreementId}  ${err}`);
    }
  }
  return { marked, skipped, failed };
}

async function main() {
  const dryRun = process.env.DRY_RUN !== "false";
  const { prisma } = await import("../src/lib/prisma");
  const { getSubscription } = await import("../src/lib/paypal");
  const { syncPaypalAgreement } = await import("../src/lib/billing-activation");

  console.log(dryRun ? "=== DRY-RUN MODE (default) ===" : "=== WRITE MODE ===");
  console.log();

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

  console.log(
    `\n${orphans.length} orphan(s) found out of ${agreementIds.length} checked.`,
  );

  if (orphans.length > 0 && !dryRun) {
    console.log("\nMarking orphans as cancelled via syncPaypalAgreement…");
    const summary = await markOrphanAgreements(orphans, syncPaypalAgreement);
    if (summary.failed > 0) {
      console.error(
        `Finished with ${summary.failed} failure(s) (${summary.marked} marked, ${summary.skipped} skipped).`,
      );
      process.exitCode = 1;
    } else {
      console.log(
        `Done (${summary.marked} marked, ${summary.skipped} skipped).`,
      );
    }
  } else if (orphans.length > 0) {
    console.log("\nDry-run mode — no DB changes made.");
    console.log(
      "To mark orphans (after Lee approves): DRY_RUN=false npx tsx scripts/list-orphan-subscriptions.ts",
    );
  }

  await prisma.$disconnect();
}

function isDirectExecution(): boolean {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(process.argv[1]) ===
      realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isDirectExecution()) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
