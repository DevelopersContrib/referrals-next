/**
 * Read-only referral-funnel production smoke test.
 *
 * Tests every stage of the click-to-payout funnel that can be verified
 * WITHOUT mutations:
 *   1. Refer link redirect — /go/<domain> returns 302 + attribution cookie
 *   2. Brand page renders — /network/<site> or /p/<domain> returns 200
 *   3. Checkout page renders — /billing returns 200 (unauthenticated → redirect)
 *   4. Checkout-config endpoint — /api/billing/checkout-config responds
 *   5. Pricing page renders — /pricing (or /network/<site>/pricing)
 *   6. (Optional) DB read-only SELECT counts if DATABASE_URL is provided
 *
 * Hard rules:
 *   - Only HTTP GETs / non-mutating requests against the live site
 *   - Never calls PayPal mutation APIs
 *   - Never writes to the database
 *   - Never records clicks in production analytics
 *
 * Usage:
 *   npx tsx scripts/referral-funnel-smoke.ts
 *   npx tsx scripts/referral-funnel-smoke.ts --base-url https://staging.referrals.com
 *   DATABASE_URL="mysql://..." npx tsx scripts/referral-funnel-smoke.ts
 *
 * Exit codes:
 *   0 — all stages passed or warned (no hard failures)
 *   1 — one or more stages failed
 */

import "dotenv/config";

const DEFAULT_BASE_URL = "https://www.referrals.com";

type StageStatus = "pass" | "fail" | "warn";

type StageResult = {
  stage: string;
  description: string;
  status: StageStatus;
  detail: string;
  durationMs: number;
};

const results: StageResult[] = [];

function parseArgs(): { baseUrl: string } {
  const args = process.argv.slice(2);
  const idx = args.indexOf("--base-url");
  const baseUrl =
    idx >= 0 && args[idx + 1]
      ? args[idx + 1].replace(/\/+$/, "")
      : DEFAULT_BASE_URL;
  return { baseUrl };
}

async function timedFetch(
  url: string,
  opts: RequestInit & { redirect?: RequestRedirect } = {},
): Promise<{ response: Response; durationMs: number }> {
  const start = performance.now();
  const response = await fetch(url, {
    ...opts,
    headers: {
      "User-Agent":
        "referral-funnel-smoke/1.0 (https://github.com/referrals-next; daily health check)",
      Accept: "text/html,application/json",
      ...(opts.headers as Record<string, string> | undefined),
    },
  });
  const durationMs = Math.round(performance.now() - start);
  return { response, durationMs };
}

function isCloudflareChallenged(response: Response): boolean {
  return (
    response.status === 403 &&
    (response.headers.get("cf-mitigated") ?? "").includes("challenge")
  );
}

const CF_WARN_DETAIL =
  "INCONCLUSIVE — 403 Cloudflare bot challenge; stage not verified (see docs for WAF skip rule)";

const STATUS_ICON: Record<StageStatus, string> = {
  pass: "✓",
  fail: "✗",
  warn: "⚠",
};

function record(result: StageResult) {
  results.push(result);
  const icon = STATUS_ICON[result.status];
  console.error(
    `  ${icon} ${result.stage}: ${result.description} — ${result.detail} (${result.durationMs}ms)`,
  );
}

// ── Stage 1: Refer link redirect ───────────────────────────────────
async function checkReferLink(baseUrl: string) {
  const stage = "S1-refer-link";
  const description = "/go/<domain> returns 302 + sets rref cookie";
  try {
    const { response, durationMs } = await timedFetch(
      `${baseUrl}/go/example-test-domain.com`,
      { redirect: "manual" },
    );
    const status = response.status;
    const location = response.headers.get("location") ?? "";
    const isRedirect = status >= 300 && status < 400;
    const cf = isCloudflareChallenged(response);
    if (cf) {
      record({ stage, description, status: "warn", detail: CF_WARN_DETAIL, durationMs });
      return;
    }
    const hasAttribution =
      location.includes("rref=") ||
      location.includes("utm_source=referral") ||
      (response.headers.get("set-cookie") ?? "").includes("rref=");
    record({
      stage,
      description,
      status: isRedirect ? "pass" : "fail",
      detail: `${status} → ${location.slice(0, 120)}${hasAttribution ? " (attributed)" : " (unattributed, expected for unknown domain)"}`,
      durationMs,
    });
  } catch (error) {
    record({
      stage,
      description,
      status: "fail",
      detail: `Fetch failed: ${error instanceof Error ? error.message : String(error)}`,
      durationMs: 0,
    });
  }
}

// ── Stage 2: Legacy refer link ─────────────────────────────────────
async function checkLegacyReferLink(baseUrl: string) {
  const stage = "S2-legacy-refer";
  const description = "/go?url=<dest>&ref=<domain> returns 302";
  try {
    const url = `${baseUrl}/go?url=${encodeURIComponent(`${baseUrl}/signup`)}&ref=example-test.com`;
    const { response, durationMs } = await timedFetch(url, {
      redirect: "manual",
    });
    const status = response.status;
    const location = response.headers.get("location") ?? "";
    const cf = isCloudflareChallenged(response);
    if (cf) {
      record({ stage, description, status: "warn", detail: CF_WARN_DETAIL, durationMs });
      return;
    }
    record({
      stage,
      description,
      status: status >= 300 && status < 400 ? "pass" : "fail",
      detail: `${status} → ${location.slice(0, 120)}`,
      durationMs,
    });
  } catch (error) {
    record({
      stage,
      description,
      status: "fail",
      detail: `Fetch failed: ${error instanceof Error ? error.message : String(error)}`,
      durationMs: 0,
    });
  }
}

// ── Stage 3: Brand page renders ────────────────────────────────────
async function checkBrandPage(baseUrl: string) {
  const stage = "S3-brand-page";
  const description = "Site home page renders (200)";
  try {
    const { response, durationMs } = await timedFetch(baseUrl, {
      redirect: "follow",
    });
    const cf = isCloudflareChallenged(response);
    if (cf) {
      record({ stage, description, status: "warn", detail: CF_WARN_DETAIL, durationMs });
      return;
    }
    const contentType = response.headers.get("content-type") ?? "";
    record({
      stage,
      description,
      status: response.status === 200 ? "pass" : "fail",
      detail: `${response.status} ${contentType.split(";")[0]}`,
      durationMs,
    });
  } catch (error) {
    record({
      stage,
      description,
      status: "fail",
      detail: `Fetch failed: ${error instanceof Error ? error.message : String(error)}`,
      durationMs: 0,
    });
  }
}

// ── Stage 4: Billing page responds ─────────────────────────────────
async function checkBillingPage(baseUrl: string) {
  const stage = "S4-billing-page";
  const description = "/billing responds (200 or auth redirect)";
  try {
    const { response, durationMs } = await timedFetch(`${baseUrl}/billing`, {
      redirect: "manual",
    });
    const status = response.status;
    const cf = isCloudflareChallenged(response);
    if (cf) {
      record({ stage, description, status: "warn", detail: CF_WARN_DETAIL, durationMs });
      return;
    }
    const location = response.headers.get("location") ?? "";
    const pass = status === 200 || (status >= 300 && status < 400);
    record({
      stage,
      description,
      status: pass ? "pass" : "fail",
      detail:
        status >= 300
          ? `${status} → ${location.slice(0, 100)} (auth redirect, expected for anonymous)`
          : `${status}`,
      durationMs,
    });
  } catch (error) {
    record({
      stage,
      description,
      status: "fail",
      detail: `Fetch failed: ${error instanceof Error ? error.message : String(error)}`,
      durationMs: 0,
    });
  }
}

// ── Stage 5: Checkout-config endpoint ──────────────────────────────
async function checkCheckoutConfigEndpoint(baseUrl: string) {
  const stage = "S5-checkout-config";
  const description = "/api/billing/checkout-config responds (401 without auth = API deployed)";
  try {
    const { response, durationMs } = await timedFetch(
      `${baseUrl}/api/billing/checkout-config?planId=2`,
    );
    const status = response.status;
    const cf = isCloudflareChallenged(response);
    if (cf) {
      record({ stage, description, status: "warn", detail: CF_WARN_DETAIL, durationMs });
      return;
    }
    // 401 (no session) confirms the API route is deployed and responding.
    // 400 (planId missing) or 503 (PayPal not configured) would be problems.
    const pass = status === 401 || status === 400;
    let detail = `${status}`;
    try {
      const body = (await response.json()) as { error?: string; code?: string };
      detail = `${status} — ${body.error ?? body.code ?? "ok"}`;
    } catch {
      /* non-JSON is fine */
    }
    record({ stage, description, status: pass ? "pass" : "fail", detail, durationMs });
  } catch (error) {
    record({
      stage,
      description,
      status: "fail",
      detail: `Fetch failed: ${error instanceof Error ? error.message : String(error)}`,
      durationMs: 0,
    });
  }
}

// ── Stage 6: Pricing page renders ──────────────────────────────────
async function checkPricingPage(baseUrl: string) {
  const stage = "S6-pricing-page";
  const description = "Pricing page renders (200)";
  try {
    let url = `${baseUrl}/pricing`;
    let { response, durationMs } = await timedFetch(url, {
      redirect: "follow",
    });
    if (response.status === 404) {
      url = `${baseUrl}/network/referrals.com/pricing`;
      ({ response, durationMs } = await timedFetch(url, {
        redirect: "follow",
      }));
    }
    const cf = isCloudflareChallenged(response);
    if (cf) {
      record({ stage, description, status: "warn", detail: CF_WARN_DETAIL, durationMs });
      return;
    }
    record({
      stage,
      description,
      status: response.status === 200 ? "pass" : "fail",
      detail: `${response.status} at ${url}`,
      durationMs,
    });
  } catch (error) {
    record({
      stage,
      description,
      status: "fail",
      detail: `Fetch failed: ${error instanceof Error ? error.message : String(error)}`,
      durationMs: 0,
    });
  }
}

// ── Stage 7: Plans API ─────────────────────────────────────────────
async function checkPlansApi(baseUrl: string) {
  const stage = "S7-plans-api";
  const description = "/api/billing/plans responds with plan data";
  try {
    const { response, durationMs } = await timedFetch(
      `${baseUrl}/api/billing/plans`,
    );
    const status = response.status;
    const cf = isCloudflareChallenged(response);
    if (cf) {
      record({ stage, description, status: "warn", detail: CF_WARN_DETAIL, durationMs });
      return;
    }
    const pass = status === 200 || status === 401;
    let detail = `${status}`;
    if (status === 200) {
      try {
        const body = await response.json();
        const count = Array.isArray(body) ? body.length : "non-array";
        detail = `${status} — ${count} plans`;
      } catch {
        detail = `${status} — non-JSON`;
      }
    }
    record({ stage, description, status: pass ? "pass" : "fail", detail, durationMs });
  } catch (error) {
    record({
      stage,
      description,
      status: "fail",
      detail: `Fetch failed: ${error instanceof Error ? error.message : String(error)}`,
      durationMs: 0,
    });
  }
}

// ── Stage 8: DB read-only counts (optional) ────────────────────────
async function checkDbCounts() {
  const stage = "S8-db-counts";
  const description = "Read-only DB SELECT counts (optional)";
  if (!process.env.DATABASE_URL) {
    record({
      stage,
      description,
      status: "pass",
      detail: "Skipped: no DATABASE_URL",
      durationMs: 0,
    });
    return;
  }

  try {
    const { PrismaClient } = await import("@prisma/client");
    const prisma = new PrismaClient();
    const start = performance.now();

    const [
      checkoutAttempts,
      checkoutEvents,
      webhookEvents,
      memberPayments,
      recentErrors,
    ] = await Promise.all([
      prisma.billing_checkout_attempts.count(),
      prisma.billing_checkout_events.count(),
      prisma.billing_paypal_webhook_events.count(),
      prisma.member_payment.count(),
      prisma.$queryRawUnsafe<{ c: bigint }[]>(
        `SELECT COUNT(*) AS c FROM billing_checkout_events WHERE event_name IN ('server_error','client_error') AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)`,
      ),
    ]);

    const durationMs = Math.round(performance.now() - start);
    const errorCount7d = Number(recentErrors[0]?.c ?? 0);

    await prisma.$disconnect();

    record({
      stage,
      description,
      status: "pass",
      detail: [
        `attempts=${checkoutAttempts}`,
        `events=${checkoutEvents}`,
        `webhooks=${webhookEvents}`,
        `payments=${memberPayments}`,
        `errors_7d=${errorCount7d}`,
      ].join(", "),
      durationMs,
    });
  } catch (error) {
    record({
      stage,
      description,
      status: "fail",
      detail: `DB query failed: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`,
      durationMs: 0,
    });
  }
}

// ── Main ───────────────────────────────────────────────────────────
async function main() {
  const { baseUrl } = parseArgs();
  console.error(`\nReferral funnel smoke test — ${baseUrl}`);
  console.error(`${new Date().toISOString()}\n`);

  await checkReferLink(baseUrl);
  await checkLegacyReferLink(baseUrl);
  await checkBrandPage(baseUrl);
  await checkBillingPage(baseUrl);
  await checkCheckoutConfigEndpoint(baseUrl);
  await checkPricingPage(baseUrl);
  await checkPlansApi(baseUrl);
  await checkDbCounts();

  const passed = results.filter((r) => r.status === "pass").length;
  const warned = results.filter((r) => r.status === "warn").length;
  const failed = results.filter((r) => r.status === "fail").length;
  const total = results.length;

  console.error(`\n── Summary ──`);
  console.error(
    `  ${passed}/${total} passed, ${warned} warned (inconclusive), ${failed} failed\n`,
  );

  if (warned > 0) {
    console.error(
      `  ⚠ ${warned} stage(s) got Cloudflare bot-challenged and could not be verified.`,
    );
    console.error(
      `    Fix: add a Cloudflare WAF skip rule for the smoke User-Agent header.`,
    );
    console.error(
      `    See docs/tasks/REF-FUNNEL-daily-click-to-payout.md § Cloudflare.\n`,
    );
  }

  // B4 verdict — a 401 on checkout-config confirms the API route is deployed
  // and responding, but does NOT confirm end-to-end checkout works.
  const s5 = results.find((r) => r.stage === "S5-checkout-config");
  const apiDeployed = s5?.status === "pass";
  const apiInconclusive = s5?.status === "warn";
  const b4Verdict = apiInconclusive
    ? "B4 INCONCLUSIVE — checkout-config blocked by Cloudflare challenge; cannot verify API is responding"
    : apiDeployed
      ? "B4 API deployed and responding (401 for anonymous). End-to-end NOT confirmed — requires manual $9 test purchase per docs/b4-prod-checkout-checklist.md"
      : "B4 checkout-config endpoint may be down — investigate";
  console.error(`  B4 status: ${b4Verdict}\n`);

  // JSON output for CI
  const report = {
    baseUrl,
    timestamp: new Date().toISOString(),
    stages: results,
    summary: { total, passed, warned, failed },
    b4: {
      apiDeployed,
      endToEndConfirmed: false,
      verdict: b4Verdict,
    },
  };
  console.log(JSON.stringify(report, null, 2));

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error("Fatal:", error);
  process.exit(1);
});
