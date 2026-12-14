/**
 * Local ESLint rule: forbid reimplementing VNOC domain-truth lookup or
 * findVnocOwnerMemberId outside their canonical shared modules.
 */

function normalizePath(filename) {
  return String(filename || "").replace(/\\/g, "/");
}

function isTestFile(filename) {
  return /\.test\.[cm]?[jt]sx?$/.test(filename);
}

/** @type {import("eslint").Rule.RuleModule} */
export const noDuplicateVnocHelpers = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require callers to import lookupVnocExternalApi and findVnocOwnerMemberId instead of reimplementing them",
    },
    schema: [],
    messages: {
      directTruthEndpoint:
        "Do not call /api/v1/mcp/domains/truth directly; import lookupVnocExternalApi from src/lib/vnoc-external-api.ts (includes AbortController timeout).",
      duplicateLookup:
        "Do not reimplement {{name}}; import lookupVnocExternalApi from src/lib/vnoc-external-api.ts (includes AbortController timeout).",
      duplicateOwnerLookup:
        "Do not reimplement findVnocOwnerMemberId; import it from src/lib/network-campaign.ts.",
    },
  },
  create(context) {
    const filename = normalizePath(context.filename);
    if (isTestFile(filename)) return {};

    const isVnocApiFile = /(?:^|\/)src\/lib\/vnoc-external-api\.ts$/.test(filename);
    const isNetworkCampaignFile = /(?:^|\/)src\/lib\/network-campaign\.ts$/.test(filename);

    function checkDeclaredName(node, name) {
      if (
        !isVnocApiFile &&
        (name === "lookupVnocDomainId" || name === "lookupVnocExternalApi")
      ) {
        context.report({
          node,
          messageId: "duplicateLookup",
          data: { name },
        });
      }
      if (!isNetworkCampaignFile && name === "findVnocOwnerMemberId") {
        context.report({
          node,
          messageId: "duplicateOwnerLookup",
        });
      }
    }

    return {
      Literal(node) {
        if (
          !isVnocApiFile &&
          typeof node.value === "string" &&
          node.value.includes("/api/v1/mcp/domains/truth")
        ) {
          context.report({ node, messageId: "directTruthEndpoint" });
        }
      },
      TemplateElement(node) {
        if (
          !isVnocApiFile &&
          typeof node.value?.raw === "string" &&
          node.value.raw.includes("/api/v1/mcp/domains/truth")
        ) {
          context.report({ node, messageId: "directTruthEndpoint" });
        }
      },
      FunctionDeclaration(node) {
        if (node.id?.type === "Identifier") {
          checkDeclaredName(node.id, node.id.name);
        }
      },
      VariableDeclarator(node) {
        if (
          node.id?.type === "Identifier" &&
          node.init &&
          (node.init.type === "ArrowFunctionExpression" ||
            node.init.type === "FunctionExpression")
        ) {
          checkDeclaredName(node.id, node.id.name);
        }
      },
    };
  },
};
