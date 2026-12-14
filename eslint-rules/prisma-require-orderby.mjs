/**
 * Local ESLint rule: require an explicit `orderBy` on Prisma `findFirst` /
 * `findMany` queries that truncate results (`take`) or match multiple `OR`
 * candidates with `findFirst`.
 */

function getObjectProperty(objectNode, propName) {
  if (!objectNode || objectNode.type !== "ObjectExpression") return null;
  for (const prop of objectNode.properties) {
    if (prop.type !== "Property" || prop.computed) continue;
    const key =
      prop.key.type === "Identifier"
        ? prop.key.name
        : prop.key.type === "Literal"
          ? String(prop.key.value)
          : null;
    if (key === propName) return prop;
  }
  return null;
}

function containsMultiCandidateOr(node) {
  if (!node || typeof node !== "object") return false;

  if (node.type === "ObjectExpression") {
    for (const prop of node.properties) {
      if (prop.type === "SpreadElement") {
        if (containsMultiCandidateOr(prop.argument)) return true;
        continue;
      }
      if (prop.type !== "Property" || prop.computed) continue;
      const key =
        prop.key.type === "Identifier"
          ? prop.key.name
          : prop.key.type === "Literal"
            ? String(prop.key.value)
            : null;
      if (key === "OR") {
        if (prop.value.type === "ArrayExpression") {
          if (prop.value.elements.length > 1) return true;
          if (prop.value.elements.some((el) => el && el.type === "SpreadElement")) {
            return true;
          }
        } else {
          return true;
        }
      }
      if (containsMultiCandidateOr(prop.value)) return true;
    }
    return false;
  }

  if (node.type === "ArrayExpression") {
    return node.elements.some((el) => containsMultiCandidateOr(el));
  }

  if (node.type === "ConditionalExpression") {
    return (
      containsMultiCandidateOr(node.consequent) ||
      containsMultiCandidateOr(node.alternate)
    );
  }

  if (node.type === "LogicalExpression") {
    return (
      containsMultiCandidateOr(node.left) ||
      containsMultiCandidateOr(node.right)
    );
  }

  return false;
}

/** @type {import("eslint").Rule.RuleModule} */
export const prismaRequireOrderby = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require explicit orderBy on Prisma findFirst/findMany calls with take or multi-candidate OR",
    },
    schema: [],
    messages: {
      missingOrderBy:
        'Prisma {{method}} with {{reason}} is nondeterministic without orderBy. Add an explicit orderBy clause (e.g. orderBy: { id: "asc" }).',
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
        if (method !== "findFirst" && method !== "findMany") return;

        // Require `<client>.<model>.findFirst/findMany` shape.
        if (node.callee.object.type !== "MemberExpression") return;

        const queryArg = node.arguments[0];
        if (!queryArg || queryArg.type !== "ObjectExpression") return;

        if (getObjectProperty(queryArg, "orderBy")) return;

        const hasTake = Boolean(getObjectProperty(queryArg, "take"));
        const whereProp = getObjectProperty(queryArg, "where");
        const hasOr =
          method === "findFirst" &&
          Boolean(whereProp && containsMultiCandidateOr(whereProp.value));

        if (!hasTake && !hasOr) return;

        const reason =
          hasTake && hasOr
            ? "`take` and `where.OR`"
            : hasTake
              ? "`take`"
              : "`where.OR`";

        context.report({
          node,
          messageId: "missingOrderBy",
          data: { method, reason },
        });
      },
    };
  },
};
