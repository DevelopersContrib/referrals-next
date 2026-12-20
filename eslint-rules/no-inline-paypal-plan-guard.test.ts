import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { noInlinePaypalPlanGuard } from "./no-inline-paypal-plan-guard.mjs";

function lintCode(
  code: string,
  filename = "src/app/api/billing/checkout-config/route.ts",
) {
  const linter = new Linter({ configType: "flat" });
  return linter.verify(
    code,
    [
      {
        files: ["**/*.ts", "**/*.tsx", "**/*.js"],
        plugins: {
          local: {
            rules: { "no-inline-paypal-plan-guard": noInlinePaypalPlanGuard },
          },
        },
        rules: { "local/no-inline-paypal-plan-guard": "error" },
      },
    ],
    filename,
  );
}

describe("local/no-inline-paypal-plan-guard", () => {
  it("flags inline isPaypalPlanLive() and PAYPAL_PLAN_NOT_FOUND in API routes", () => {
    const messages = lintCode(`
      async function handler(paypalPlanId) {
        if (!(await isPaypalPlanLive(paypalPlanId))) {
          return { code: "PAYPAL_PLAN_NOT_FOUND" };
        }
      }
    `);
    expect(messages).toHaveLength(2);
    expect(messages.map((m) => m.messageId)).toEqual([
      "inlinePlanLivenessCheck",
      "inlinePlanNotFoundCode",
    ]);
  });

  it("allows isPaypalPlanLive() and PAYPAL_PLAN_NOT_FOUND inside src/lib/billing-plan-guard.ts", () => {
    const messages = lintCode(
      `
      export async function guard(id) {
        if (!(await isPaypalPlanLive(id))) return { code: "PAYPAL_PLAN_NOT_FOUND" };
        return null;
      }
      `,
      "src/lib/billing-plan-guard.ts",
    );
    expect(messages).toHaveLength(0);
  });

  it("allows defining isPaypalPlanLive in src/lib/billing-plan-cache.ts", () => {
    const messages = lintCode(
      `export async function isPaypalPlanLive(id) { return Boolean(id); }`,
      "src/lib/billing-plan-cache.ts",
    );
    expect(messages).toHaveLength(0);
  });

  it("allows calling guardEnvGatedPaypalPlan in billing routes", () => {
    const messages = lintCode(`
      import { guardEnvGatedPaypalPlan } from "@/lib/billing-plan-guard";
      async function handler(opts) {
        const unavailable = await guardEnvGatedPaypalPlan(opts);
        if (unavailable) return unavailable;
      }
    `);
    expect(messages).toHaveLength(0);
  });
});
