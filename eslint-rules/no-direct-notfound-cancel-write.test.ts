import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { noDirectNotfoundCancelWrite } from "./no-direct-notfound-cancel-write.mjs";

function lintCode(
  code: string,
  filename = "scripts/list-orphan-subscriptions.ts",
) {
  const linter = new Linter({ configType: "flat" });
  return linter.verify(
    code,
    [
      {
        files: ["**/*.ts", "**/*.tsx", "**/*.js"],
        plugins: {
          local: {
            rules: {
              "no-direct-notfound-cancel-write": noDirectNotfoundCancelWrite,
            },
          },
        },
        rules: { "local/no-direct-notfound-cancel-write": "error" },
      },
    ],
    filename,
  );
}

describe("local/no-direct-notfound-cancel-write", () => {
  it("flags direct notfound: template/string literals and raw prefix constant outside billing-activation.ts", () => {
    const messages = lintCode(`
      const a = \`notfound:\${nowIso}\`;
      const b = "notfound:2026-01-01T00:00:00Z";
      const c = NOT_FOUND_CANCEL_PREFIX + nowIso;
    `);
    expect(messages).toHaveLength(3);
    expect(messages.map((m) => m.messageId)).toEqual([
      "directNotFoundStamp",
      "directNotFoundStamp",
      "directNotFoundStamp",
    ]);
  });

  it("allows canonical definition and writes in src/lib/billing-activation.ts", () => {
    const messages = lintCode(
      `
      export const NOT_FOUND_CANCEL_PREFIX = "notfound:";
      const stamp = \`\${NOT_FOUND_CANCEL_PREFIX}\${new Date().toISOString()}\`;
      `,
      "src/lib/billing-activation.ts",
    );
    expect(messages).toHaveLength(0);
  });

  it("allows calling syncPaypalAgreement and isNotFoundCancel elsewhere", () => {
    const messages = lintCode(
      `
      import { isNotFoundCancel, syncPaypalAgreement } from "@/lib/billing-activation";
      async function handle(val, id) {
        if (isNotFoundCancel(val)) return 410;
        await syncPaypalAgreement(id);
      }
      `,
      "src/app/api/billing/reactivate/route.ts",
    );
    expect(messages).toHaveLength(0);
  });
});
