/**
 * Local ESLint rule: forbid caller-side `??` / `||` fallbacks on
 * `outboundBrandHref(...)` because the helper itself owns the fallback and
 * always returns a `string`.
 */

function isOutboundBrandHrefCall(node) {
  return (
    node &&
    node.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    node.callee.name === "outboundBrandHref"
  );
}

/** @type {import("eslint").Rule.RuleModule} */
export const noOutboundHrefFallback = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow caller-side ?? or || fallbacks on outboundBrandHref()",
    },
    schema: [],
    messages: {
      redundantFallback:
        "outboundBrandHref() already handles its fallback and returns a non-null string. Remove the caller-side {{operator}} fallback so call sites cannot diverge.",
    },
  },
  create(context) {
    return {
      LogicalExpression(node) {
        if (node.operator !== "??" && node.operator !== "||") return;
        if (!isOutboundBrandHrefCall(node.left)) return;
        context.report({
          node,
          messageId: "redundantFallback",
          data: { operator: node.operator },
        });
      },
    };
  },
};
