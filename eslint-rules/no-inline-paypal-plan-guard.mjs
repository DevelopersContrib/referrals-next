/**
 * Local ESLint rule: forbid calling isPaypalPlanLive() or returning
 * PAYPAL_PLAN_NOT_FOUND inline outside src/lib/billing-plan-guard.ts.
 */

function normalizePath(filename) {
  return String(filename || "").replace(/\\/g, "/");
}

function isTestFile(filename) {
  return /\.test\.[cm]?[jt]sx?$/.test(filename);
}

/** @type {import("eslint").Rule.RuleModule} */
export const noInlinePaypalPlanGuard = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require billing routes to use guardEnvGatedPaypalPlan instead of duplicating isPaypalPlanLive / PAYPAL_PLAN_NOT_FOUND checks inline",
    },
    schema: [],
    messages: {
      inlinePlanLivenessCheck:
        'Do not call isPaypalPlanLive() inline; use guardEnvGatedPaypalPlan from "@/lib/billing-plan-guard" so env-gated plan checks and 503 responses cannot drift.',
      inlinePlanNotFoundCode:
        'Do not construct "PAYPAL_PLAN_NOT_FOUND" responses inline in API routes; use guardEnvGatedPaypalPlan from "@/lib/billing-plan-guard".',
    },
  },
  create(context) {
    const filename = normalizePath(context.filename);
    if (isTestFile(filename)) return {};

    const isGuardFile = /(?:^|\/)src\/lib\/billing-plan-guard\.ts$/.test(
      filename,
    );
    if (isGuardFile) return {};

    const isCacheFile = /(?:^|\/)src\/lib\/billing-plan-cache\.ts$/.test(
      filename,
    );
    const isApiRoute = /(?:^|\/)src\/app\/api\//.test(filename);

    return {
      CallExpression(node) {
        if (isCacheFile) return;
        const callee = node.callee;
        const name =
          callee.type === "Identifier"
            ? callee.name
            : callee.type === "MemberExpression" &&
                !callee.computed &&
                callee.property.type === "Identifier"
              ? callee.property.name
              : null;
        if (name === "isPaypalPlanLive") {
          context.report({ node, messageId: "inlinePlanLivenessCheck" });
        }
      },
      Literal(node) {
        if (
          isApiRoute &&
          typeof node.value === "string" &&
          node.value === "PAYPAL_PLAN_NOT_FOUND"
        ) {
          context.report({ node, messageId: "inlinePlanNotFoundCode" });
        }
      },
      TemplateElement(node) {
        if (
          isApiRoute &&
          typeof node.value?.raw === "string" &&
          node.value.raw.includes("PAYPAL_PLAN_NOT_FOUND")
        ) {
          context.report({ node, messageId: "inlinePlanNotFoundCode" });
        }
      },
    };
  },
};
