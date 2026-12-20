/**
 * Local ESLint rule: require every interactive mobile header element
 * (<Link>, <a>, <button>) in public-mobile-nav.tsx and inside lg:hidden blocks
 * of src/app/(public)/layout.tsx to declare an explicit >=44px touch-target
 * contract (min-h-11 / size-11 / h-11 or MOBILE_*_TOUCH_TARGET_CLASS).
 */

const TOUCH_TARGET_TOKEN =
  /(?:^|\s)(?:min-h-(?:11|12|14|16|\[4[4-9]px\]|\[[5-9]\dpx\])|h-(?:11|12|14|16|\[4[4-9]px\]|\[[5-9]\dpx\])|size-(?:11|12|14|16|\[4[4-9]px\]|\[[5-9]\dpx\]))(?:\s|$)/;

const LG_HIDDEN_TOKEN = /(?:^|\s)lg:hidden(?:\s|$)/;

const TOUCH_TARGET_IDENTIFIERS = new Set([
  "MOBILE_TOUCH_TARGET_CLASS",
  "MOBILE_ICON_TOUCH_TARGET_CLASS",
]);

function normalizePath(filename) {
  return String(filename || "").replace(/\\/g, "/");
}

function isTestFile(filename) {
  return /\.test\.[cm]?[jt]sx?$/.test(filename);
}

function getJsxElementName(openingElement) {
  if (!openingElement || !openingElement.name) return null;
  if (openingElement.name.type === "JSXIdentifier") {
    return openingElement.name.name;
  }
  return null;
}

function getClassNameAttribute(openingElement) {
  for (const attr of openingElement.attributes || []) {
    if (
      attr.type === "JSXAttribute" &&
      attr.name?.type === "JSXIdentifier" &&
      attr.name.name === "className"
    ) {
      return attr.value;
    }
  }
  return null;
}

function collectClassStringsAndIds(node, strings, ids) {
  if (!node) return;
  if (node.type === "Literal" && typeof node.value === "string") {
    strings.push(node.value);
    return;
  }
  if (node.type === "JSXExpressionContainer") {
    collectClassStringsAndIds(node.expression, strings, ids);
    return;
  }
  if (node.type === "TemplateLiteral") {
    for (const q of node.quasis) {
      if (typeof q.value?.raw === "string") strings.push(q.value.raw);
    }
    for (const expr of node.expressions) {
      collectClassStringsAndIds(expr, strings, ids);
    }
    return;
  }
  if (node.type === "Identifier") {
    ids.add(node.name);
    return;
  }
  if (node.type === "CallExpression") {
    for (const arg of node.arguments) {
      collectClassStringsAndIds(arg, strings, ids);
    }
    return;
  }
  if (node.type === "ConditionalExpression") {
    collectClassStringsAndIds(node.consequent, strings, ids);
    collectClassStringsAndIds(node.alternate, strings, ids);
    return;
  }
  if (node.type === "LogicalExpression") {
    collectClassStringsAndIds(node.left, strings, ids);
    collectClassStringsAndIds(node.right, strings, ids);
    return;
  }
  if (node.type === "ArrayExpression") {
    for (const el of node.elements) {
      collectClassStringsAndIds(el, strings, ids);
    }
  }
}

function classNameHasPattern(openingElement, regex) {
  const value = getClassNameAttribute(openingElement);
  if (!value) return false;
  const strings = [];
  const ids = new Set();
  collectClassStringsAndIds(value, strings, ids);
  return strings.some((s) => regex.test(s));
}

function hasExplicitTouchTarget(openingElement) {
  const value = getClassNameAttribute(openingElement);
  if (!value) return false;
  const strings = [];
  const ids = new Set();
  collectClassStringsAndIds(value, strings, ids);
  for (const id of ids) {
    if (TOUCH_TARGET_IDENTIFIERS.has(id)) return true;
  }
  return strings.some((s) => TOUCH_TARGET_TOKEN.test(s));
}

function isInsideLgHidden(node) {
  let current = node.parent;
  while (current) {
    if (
      current.type === "JSXElement" &&
      classNameHasPattern(current.openingElement, LG_HIDDEN_TOKEN)
    ) {
      return true;
    }
    current = current.parent;
  }
  return false;
}

const INTERACTIVE_ELEMENTS = new Set(["a", "button", "Link"]);

/** @type {import("eslint").Rule.RuleModule} */
export const mobileHeaderTouchTarget = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require explicit >=44px touch targets on mobile header interactive elements",
    },
    schema: [],
    messages: {
      missingTouchTarget:
        'Mobile header <{{element}}> must declare an explicit 44px touch target (min-h-11 / size-11) or use MobileNavLink / MobileNavAccordion / MobileNavAction* / MOBILE_TOUCH_TARGET_CLASS from "@/components/marketing/public-mobile-nav".',
    },
  },
  create(context) {
    const filename = normalizePath(context.filename);
    if (isTestFile(filename)) return {};

    const isMobileNavFile =
      /(?:^|\/)src\/components\/marketing\/public-mobile-nav\.tsx$/.test(
        filename,
      );
    const isPublicLayoutFile =
      /(?:^|\/)src\/app\/\(public\)\/layout\.tsx$/.test(filename);

    if (!isMobileNavFile && !isPublicLayoutFile) return {};

    return {
      JSXOpeningElement(node) {
        const name = getJsxElementName(node);
        if (!name || !INTERACTIVE_ELEMENTS.has(name)) return;

        if (isPublicLayoutFile) {
          const isMobileScoped =
            classNameHasPattern(node, LG_HIDDEN_TOKEN) ||
            isInsideLgHidden(node);
          if (!isMobileScoped) return;
        }

        if (!hasExplicitTouchTarget(node)) {
          context.report({
            node,
            messageId: "missingTouchTarget",
            data: { element: name },
          });
        }
      },
    };
  },
};
