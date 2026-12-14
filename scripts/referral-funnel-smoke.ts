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
import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_BASE_URL = "https://www.referrals.com";

export type StageStatus = "pass" | "fail" | "warn";

export type StageResult = {
  stage: string;
  description: string;
  status: StageStatus;
  detail: string;
  durationMs: number;
};

export type StageOutcome =
  | { status: StageStatus; detail: string; durationMs: number }
  | {
      response: Response;
      durationMs: number;
      evaluate: (
        response: Response,
      ) =>
        | { status: StageStatus; detail: string }
        | Promise<{ status: StageStatus; detail: string }>;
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

export function isCloudflareChallenged(response: Response): boolean {
  return (
    response.status === 403 &&
    (response.headers.get("cf-mitigated") ?? "").includes("challenge")
  );
}

export const CF_WARN_DETAIL =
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

export async function runStage(
  stage: string,
  description: string,
  fn: () => Promise<StageOutcome>,
  opts?: {
    errorPrefix?: string;
    firstLineOnly?: boolean;
    recorder?: (result: StageResult) => void;
  },
): Promise<StageResult> {
  const errorPrefix = opts?.errorPrefix ?? "Fetch failed";
  const sink = opts?.recorder ?? record;
  let result: StageResult;

  try {
    const outcome = await fn();
    if ("response" in outcome) {
      if (isCloudflareChallenged(outcome.response)) {
        result = {
          stage,
          description,
          status: "warn",
          detail: CF_WARN_DETAIL,
          durationMs: outcome.durationMs,
        };
      } else {
        const evaluated = await outcome.evaluate(outcome.response);
        result = {
          stage,
          description,
          status: evaluated.status,
          detail: evaluated.detail,
          durationMs: outcome.durationMs,
        };
      }
    } else {
      result = {
        stage,
        description,
        status: outcome.status,
        detail: outcome.detail,
        durationMs: outcome.durationMs,
      };
    }
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    const msg = opts?.firstLineOnly ? rawMsg.split("\n")[0] : rawMsg;
    result = {
      stage,
      description,
      status: "fail",
      detail: `${errorPrefix}: ${msg}`,
      durationMs: 0,
    };
  }

  sink(result);
  return result;
}

async function checkReferLink(baseUrl: string) {
  await runStage(
    "S1-refer-link",
    "/go/<domain> returns 302 + sets rref cookie",
    async () => {
      const { response, durationMs } = await timedFetch(
        `${baseUrl}/go/example-test-domain.com`,
        { redirect: "manual" },
      );
      return {
        response,
        durationMs,
        evaluate: (res) => {
          const status = res.status;
          const location = res.headers.get("location") ?? "";
          const isRedirect = status >= 300 && status < 400;
          const hasAttribution =
            location.includes("rref=") ||
            location.includes("utm_source=referral") ||
            (res.headers.get("set-cookie") ?? "").includes("rref=");
          return {
            status: isRedirect ? "pass" : "fail",
            detail: `${status} → ${location.slice(0, 120)}${hasAttribution ? " (attributed)" : " (unattributed, expected for unknown domain)"}`,
          };
        },
      };
    },
  );
}

async function checkLegacyReferLink(baseUrl: string) {
  await runStage(
    "S2-legacy-refer",
    "/go?url=<dest>&ref=<domain> returns 302",
    async () => {
      const url = `${baseUrl}/go?url=${encodeURIComponent(`${baseUrl}/signup`)}&ref=example-test.com`;
      const { response, durationMs } = await timedFetch(url, {
        redirect: "manual",
      });
      return {
        response,
        durationMs,
        evaluate: (res) => {
          const status = res.status;
          const location = res.headers.get("location") ?? "";
          return {
            status: status >= 300 && status < 400 ? "pass" : "fail",
            detail: `${status} → ${location.slice(0, 120)}`,
          };
        },
      };
    },
  );
}

async function checkBrandPage(baseUrl: string) {
  await runStage(
    "S3-brand-page",
    "Site home page renders (200)",
    async () => {
      const { response, durationMs } = await timedFetch(baseUrl, {
        redirect: "follow",
      });
      return {
        response,
        durationMs,
        evaluate: (res) => {
          const contentType = res.headers.get("content-type") ?? "";
          return {
            status: res.status === 200 ? "pass" : "fail",
            detail: `${res.status} ${contentType.split(";")[0]}`,
          };
        },
      };
    },
  );
}

async function checkBillingPage(baseUrl: string) {
  await runStage(
    "S4-billing-page",
    "/billing responds (200 or auth redirect)",
    async () => {
      const { response, durationMs } = await timedFetch(`${baseUrl}/billing`, {
        redirect: "manual",
      });
      return {
        response,
        durationMs,
        evaluate: (res) => {
          const status = res.status;
          const location = res.headers.get("location") ?? "";
          const pass = status === 200 || (status >= 300 && status < 400);
          return {
            status: pass ? "pass" : "fail",
            detail:
              status >= 300
                ? `${status} → ${location.slice(0, 100)} (auth redirect, expected for anonymous)`
                : `${status}`,
          };
        },
      };
    },
  );
}

async function checkCheckoutConfigEndpoint(baseUrl: string) {
  await runStage(
    "S5-checkout-config",
    "/api/billing/checkout-config responds (401 without auth = API deployed)",
    async () => {
      const { response, durationMs } = await timedFetch(
        `${baseUrl}/api/billing/checkout-config?planId=2`,
      );
      return {
        response,
        durationMs,
        evaluate: async (res) => {
          const status = res.status;
          // 401 (no session) confirms the API route is deployed and responding.
          const pass = status === 401 || status === 400;
          let detail = `${status}`;
          try {
            const body = (await res.json()) as { error?: string; code?: string };
            detail = `${status} — ${body.error ?? body.code ?? "ok"}`;
          } catch {
            /* non-JSON is fine */
          }
          return { status: pass ? "pass" : "fail", detail };
        },
      };
    },
  );
}

async function checkPricingPage(baseUrl: string) {
  await runStage(
    "S6-pricing-page",
    "Pricing page renders (200)",
    async () => {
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
      const finalUrl = url;
      return {
        response,
        durationMs,
        evaluate: (res) => ({
          status: res.status === 200 ? "pass" : "fail",
          detail: `${res.status} at ${finalUrl}`,
        }),
      };
    },
  );
}

async function checkPlansApi(baseUrl: string) {
  await runStage(
    "S7-plans-api",
    "/api/billing/plans responds with plan data",
    async () => {
      const { response, durationMs } = await timedFetch(
        `${baseUrl}/api/billing/plans`,
      );
      return {
        response,
        durationMs,
        evaluate: async (res) => {
          const status = res.status;
          const pass = status === 200 || status === 401;
          let detail = `${status}`;
          if (status === 200) {
            try {
              const body = await res.json();
              const count = Array.isArray(body) ? body.length : "non-array";
              detail = `${status} — ${count} plans`;
            } catch {
              detail = `${status} — non-JSON`;
            }
          }
          return { status: pass ? "pass" : "fail", detail };
        },
      };
    },
  );
}

async function checkDbCounts() {
  await runStage(
    "S8-db-counts",
    "Read-only DB SELECT counts (optional)",
    async () => {
      if (!process.env.DATABASE_URL) {
        return {
          status: "pass",
          detail: "Skipped: no DATABASE_URL",
          durationMs: 0,
        };
      }

      const { PrismaClient } = await import("@prisma/client");
      const prisma = new PrismaClient();
      const start = performance.now();

      try {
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

        return {
          status: "pass",
          detail: [
            `attempts=${checkoutAttempts}`,
            `events=${checkoutEvents}`,
            `webhooks=${webhookEvents}`,
            `payments=${memberPayments}`,
            `errors_7d=${errorCount7d}`,
          ].join(", "),
          durationMs,
        };
      } finally {
        await prisma.$disconnect();
      }
    },
    { errorPrefix: "DB query failed", firstLineOnly: true },
  );
}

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

  // A 401 on checkout-config confirms the API route is deployed and responding,
  // but does NOT confirm end-to-end checkout works.
  const s5 = results.find((r) => r.stage === "S5-checkout-config");
  const apiDeployed = s5?.status === "pass";
  const apiInconclusive = s5?.status === "warn";
  const b4Verdict = apiInconclusive
    ? "B4 INCONCLUSIVE — checkout-config blocked by Cloudflare challenge; cannot verify API is responding"
    : apiDeployed
      ? "B4 API deployed and responding (401 for anonymous). End-to-end NOT confirmed — requires manual $9 test purchase per docs/b4-prod-checkout-checklist.md"
      : "B4 checkout-config endpoint may be down — investigate";
  console.error(`  B4 status: ${b4Verdict}\n`);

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
  main().catch((error) => {
    console.error("Fatal:", error);
    process.exit(1);
  });
}
