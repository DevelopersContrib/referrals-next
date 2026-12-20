/**
 * Local ESLint rule: forbid writing or constructing "notfound:" agreement_cancel
 * stamps outside src/lib/billing-activation.ts so all 404 orphan cancellations
 * flow through syncPaypalAgreement().
 */

function normalizePath(filename) {
  return String(filename || "").replace(/\\/g, "/");
}

function isTestFile(filename) {
  return /\.test\.[cm]?[jt]sx?$/.test(filename);
}

/** @type {import("eslint").Rule.RuleModule} */
export const noDirectNotfoundCancelWrite = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbid writing or constructing notfound: agreement_cancel stamps outside src/lib/billing-activation.ts",
    },
    schema: [],
    messages: {
      directNotFoundStamp:
        'Do not construct or write "notfound:" agreement_cancel stamps directly; call syncPaypalAgreement from "@/lib/billing-activation" (or check stamps with isNotFoundCancel).',
    },
  },
  create(context) {
    const filename = normalizePath(context.filename);
    if (isTestFile(filename)) return {};

    const isCanonicalFile = /(?:^|\/)src\/lib\/billing-activation\.ts$/.test(
      filename,
    );
    if (isCanonicalFile) return {};

    return {
      Literal(node) {
        if (
          typeof node.value === "string" &&
          node.value.includes("notfound:")
        ) {
          context.report({ node, messageId: "directNotFoundStamp" });
        }
      },
      TemplateElement(node) {
        if (
          typeof node.value?.raw === "string" &&
          node.value.raw.includes("notfound:")
        ) {
          context.report({ node, messageId: "directNotFoundStamp" });
        }
      },
      Identifier(node) {
        if (node.name !== "NOT_FOUND_CANCEL_PREFIX") return;
        // Skip import specifiers so a single error is reported at usage if imported;
        // actually forbid importing/using the raw prefix outside billing-activation.ts too.
        if (
          node.parent?.type === "ImportSpecifier" &&
          node.parent.imported === node &&
          node.parent.local !== node
        ) {
          return;
        }
        context.report({ node, messageId: "directNotFoundStamp" });
      },
    };
  },
};
