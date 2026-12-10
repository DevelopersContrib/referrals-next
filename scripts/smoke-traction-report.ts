/**
 * Traction report smoke.
 *
 *   npx tsx scripts/smoke-traction-report.ts
 *
 * Offline checks (always): window math, admin gate, customer vs inventory SQL.
 * Live check (DATABASE_URL): last-two-months report must return, and customer
 * widget rows must never exceed all widget rows.
 */
import { readFileSync } from "fs";
import { join } from "path";
import {
  lastMonthsRange,
  monthSlices,
  isCompletedPaymentStatus,
} from "../src/lib/traction-windows";
import { funnelPct } from "../src/lib/traction-report";

let failures = 0;

function fail(msg: string) {
  console.error(`FAIL: ${msg}`);
  failures += 1;
}

function pass(msg: string) {
  console.log(`OK: ${msg}`);
}

function readRepoFile(relPath: string): string {
  return readFileSync(join(process.cwd(), relPath), "utf8");
}

function testWindows() {
  console.log("\n=== Windows ===\n");
  const now = new Date("2026-12-09T18:42:00Z");
  const { since, until } = lastMonthsRange(now, 2);
  if (since.toISOString() !== "2026-10-09T00:00:00.000Z") {
    fail(`since ${since.toISOString()}`);
  } else {
    pass("last two months from 9 Dec starts 9 Oct");
  }
  const labels = monthSlices(since, until).map((s) => s.label);
  if (labels.join("|") !== "Oct 9–31|November|Dec 1–9") {
    fail(`slices ${labels.join(", ")}`);
  } else {
    pass("month slices are Oct 9–31 / November / Dec 1–9");
  }
  if (!isCompletedPaymentStatus("completed") || isCompletedPaymentStatus("Active")) {
    fail("completed-payment filter");
  } else {
    pass("only status=completed counts as cash");
  }
  if (funnelPct(265, 3704) !== "7.2%") fail("funnelPct");
  else pass("funnelPct 265/3704 = 7.2%");
}

function testWiring() {
  console.log("\n=== Wiring ===\n");
  const page = readRepoFile("src/app/(admin)/admin/traction/page.tsx");
  if (!page.includes("getTractionReport")) fail("page must load getTractionReport");
  else pass("admin traction page loads the report");
  if (!page.includes("Customer widget signups")) fail("page must highlight customer widgets");
  else pass("page highlights customer widget signups");

  const sidebar = readRepoFile("src/components/admin/admin-sidebar.tsx");
  if (!sidebar.includes('href: "/admin/traction"')) fail("sidebar must link Traction");
  else pass("sidebar links Traction");

  const layout = readRepoFile("src/app/(admin)/layout.tsx");
  if (!layout.includes("sessionIsPlatformAdmin")) fail("admin layout must stay gated");
  else pass("admin layout still requires a platform admin");

  const lib = readRepoFile("src/lib/traction-report.ts");
  if (!lib.includes("getExcludedMemberIds")) fail("report must exclude admin/test");
  else pass("report excludes admin/test members");
  if (!lib.includes("LOWER(mp.status) = 'completed'")) fail("report must require completed payments");
  else pass("report counts completed payments only");
  if (!lib.includes('sqlNotIn("c.member_id"') && !lib.includes("c.member_id NOT IN")) {
    fail("customer widgets must drop admin owners");
  }
  else pass("customer widgets drop admin-owned campaigns");
}

async function testLive() {
  if (!process.env.DATABASE_URL) {
    console.log("\n=== Live DB skipped (no DATABASE_URL) ===\n");
    return;
  }
  console.log("\n=== Live DB ===\n");
  const { getTractionReport } = await import("../src/lib/traction-report");
  const { prisma } = await import("../src/lib/prisma");
  try {
    const report = await getTractionReport({ months: 2 });
    if (report.totals.customerParticipants > report.totals.allParticipants) {
      fail("customer widgets cannot exceed all widget rows");
    } else {
      pass(
        `customer ${report.totals.customerParticipants} ≤ all ${report.totals.allParticipants}`,
      );
    }
    if (report.funnel.withBrand > report.funnel.signedUp) {
      fail("funnel brand count cannot exceed signups");
    } else {
      pass(
        `funnel ${report.funnel.signedUp} signed up → ${report.funnel.withBrand} with brand`,
      );
    }
    if (!(report.mrr >= 0)) fail("MRR must be a number ≥ 0");
    else pass(`MRR ${report.mrr}`);
    if (report.slices.length < 2) fail("expected at least two month slices");
    else pass(`${report.slices.length} month slices`);
    console.log(
      JSON.stringify(
        {
          since: report.since,
          until: report.until,
          members: report.totals.members,
          brands: report.totals.brands,
          customerWidgets: report.totals.customerParticipants,
          allWidgets: report.totals.allParticipants,
          mrr: report.mrr,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  console.log("\n=== Traction report smoke ===\n");
  testWindows();
  testWiring();
  await testLive();
  if (failures) {
    console.error(`\n${failures} failure(s)`);
    process.exit(1);
  }
  console.log("\nAll smoke checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
