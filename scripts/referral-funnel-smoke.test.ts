import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

const SMOKE_SCRIPT_PATH = fileURLToPath(
  new URL("./referral-funnel-smoke.ts", import.meta.url),
);

function readSmokeScriptSource(): string {
  return readFileSync(SMOKE_SCRIPT_PATH, "utf8");
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}

describe("referral-funnel-smoke structural guards", () => {
  it("centralizes Cloudflare check, error formatting, and record() inside runStage", () => {
    const code = stripComments(readSmokeScriptSource());

    const cfCalls = code.match(/\bisCloudflareChallenged\s*\(/g) ?? [];
    // 1 declaration + 1 call site inside runStage
    expect(cfCalls).toHaveLength(2);

    const fetchFailedLiterals = code.match(/Fetch failed/g) ?? [];
    expect(fetchFailedLiterals).toHaveLength(1);

    const recordCalls = code.match(/\brecord\s*\(/g) ?? [];
    // 1 declaration + 0 direct stage calls (runStage uses sink/record reference)
    expect(recordCalls.length).toBeLessThanOrEqual(2);

    const runStageCalls = code.match(/\brunStage\s*\(/g) ?? [];
    // 1 declaration + 8 stages
    expect(runStageCalls.length).toBeGreaterThanOrEqual(9);
  });

  it("stays strictly read-only (GET + SELECT only)", () => {
    const code = stripComments(readSmokeScriptSource());

    expect(code).not.toMatch(/method\s*:\s*["'`](POST|PUT|PATCH|DELETE)["'`]/i);
    expect(code).not.toMatch(
      /\.(create|createMany|update|updateMany|upsert|delete|deleteMany|executeRaw|executeRawUnsafe)\s*\(/,
    );
    expect(code).not.toMatch(
      /\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|DROP\s+TABLE|ALTER\s+TABLE|TRUNCATE\s+TABLE)\b/i,
    );
  });
});

describe("runStage", () => {
  it("records pass/fail outcomes from HTTP stages", async () => {
    const { runStage } = await import("./referral-funnel-smoke");
    const recorded: unknown[] = [];
    const response = new Response("ok", { status: 200 });

    const res = await runStage(
      "S-test",
      "home renders",
      async () => ({
        response,
        durationMs: 42,
        evaluate: (r) => ({
          status: r.status === 200 ? "pass" : "fail",
          detail: `${r.status}`,
        }),
      }),
      { recorder: (r) => recorded.push(r) },
    );

    expect(res).toEqual({
      stage: "S-test",
      description: "home renders",
      status: "pass",
      detail: "200",
      durationMs: 42,
    });
    expect(recorded).toEqual([res]);
  });

  it("short-circuits Cloudflare 403 challenges to warn without calling evaluate", async () => {
    const { runStage, CF_WARN_DETAIL } = await import("./referral-funnel-smoke");
    const recorded: unknown[] = [];
    const evaluate = vi.fn(() => ({ status: "fail" as const, detail: "should not run" }));
    const cfResponse = new Response("challenge", {
      status: 403,
      headers: { "cf-mitigated": "challenge" },
    });

    const res = await runStage(
      "S1-refer-link",
      "/go/<domain> returns 302",
      async () => ({
        response: cfResponse,
        durationMs: 88,
        evaluate,
      }),
      { recorder: (r) => recorded.push(r) },
    );

    expect(evaluate).not.toHaveBeenCalled();
    expect(res).toEqual({
      stage: "S1-refer-link",
      description: "/go/<domain> returns 302",
      status: "warn",
      detail: CF_WARN_DETAIL,
      durationMs: 88,
    });
    expect(recorded).toEqual([res]);
  });

  it("catches thrown errors and records Fetch failed with durationMs 0", async () => {
    const { runStage } = await import("./referral-funnel-smoke");
    const recorded: unknown[] = [];

    const res = await runStage(
      "S3-brand-page",
      "Site home page renders (200)",
      async () => {
        throw new Error("ECONNREFUSED");
      },
      { recorder: (r) => recorded.push(r) },
    );

    expect(res).toEqual({
      stage: "S3-brand-page",
      description: "Site home page renders (200)",
      status: "fail",
      detail: "Fetch failed: ECONNREFUSED",
      durationMs: 0,
    });
    expect(recorded).toEqual([res]);
  });

  it("supports custom errorPrefix and firstLineOnly for DB stages", async () => {
    const { runStage } = await import("./referral-funnel-smoke");
    const recorded: unknown[] = [];

    const res = await runStage(
      "S8-db-counts",
      "Read-only DB SELECT counts (optional)",
      async () => {
        throw new Error("Access denied\nstack detail");
      },
      {
        errorPrefix: "DB query failed",
        firstLineOnly: true,
        recorder: (r) => recorded.push(r),
      },
    );

    expect(res).toEqual({
      stage: "S8-db-counts",
      description: "Read-only DB SELECT counts (optional)",
      status: "fail",
      detail: "DB query failed: Access denied",
      durationMs: 0,
    });
    expect(recorded).toEqual([res]);
  });
});
