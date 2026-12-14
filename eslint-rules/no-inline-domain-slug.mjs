/**
 * Local ESLint rule: forbid inline `.replace(/\./g, "-")` / `.replaceAll(".", "-")`
 * domain slugging and direct callers to `slugifyDomain` in `src/lib/brand-slug.ts`.
 */

function isDashLiteral(node) {
  return node && node.type === "Literal" && node.value === "-";
}

function isDotRegexLiteral(node) {
  return (
    node &&
    node.type === "Literal" &&
    node.regex &&
    node.regex.pattern === "\\." &&
    node.regex.flags.includes("g")
  );
}

function isDotStringLiteral(node) {
  return node && node.type === "Literal" && node.value === ".";
}

/** @type {import("eslint").Rule.RuleModule} */
export const noInlineDomainSlug = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Use slugifyDomain from src/lib/brand-slug.ts instead of inline dot-to-hyphen replacement",
    },
    schema: [],
    messages: {
      useSlugifyDomain:
        'Do not derive domain slugs inline with .replace(/\\./g, "-"); import slugifyDomain from "@/lib/brand-slug".',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee.type !== "MemberExpression" || node.callee.computed) {
          return;
        }
        const method =
          node.callee.property.type === "Identifier"
            ? node.callee.property.name
            : null;
        if (node.arguments.length !== 2) return;
        const [first, second] = node.arguments;

        if (
          method === "replace" &&
          isDotRegexLiteral(first) &&
          isDashLiteral(second)
        ) {
          context.report({ node, messageId: "useSlugifyDomain" });
          return;
        }

        if (
          method === "replaceAll" &&
          isDotStringLiteral(first) &&
          isDashLiteral(second)
        ) {
          context.report({ node, messageId: "useSlugifyDomain" });
        }
      },
    };
  },
};
