import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { noDuplicateVnocHelpers } from "./no-duplicate-vnoc-helpers.mjs";

function lintCode(code: string, filename = "scripts/add-mortgage-brands.ts") {
  const linter = new Linter({ configType: "flat" });
  return linter.verify(
    code,
    [
      {
        files: ["**/*.ts", "**/*.js"],
        plugins: {
          local: { rules: { "no-duplicate-vnoc-helpers": noDuplicateVnocHelpers } },
        },
        rules: { "local/no-duplicate-vnoc-helpers": "error" },
      },
    ],
    filename,
  );
}

describe("local/no-duplicate-vnoc-helpers", () => {
  it("flags reimplemented findVnocOwnerMemberId and lookupVnocDomainId outside shared modules", () => {
    const messages = lintCode(`
      async function findVnocOwnerMemberId() { return null; }
      async function lookupVnocDomainId(domain) {
        const url = \`\${baseUrl}/api/v1/mcp/domains/truth?domain=\${domain}\`;
        return fetch(url);
      }
    `);
    expect(messages).toHaveLength(3);
    expect(messages.map((m) => m.messageId)).toEqual([
      "duplicateOwnerLookup",
      "duplicateLookup",
      "directTruthEndpoint",
    ]);
  });

  it("allows canonical implementations in src/lib/vnoc-external-api.ts and src/lib/network-campaign.ts", () => {
    expect(
      lintCode(
        `export async function lookupVnocExternalApi(d) { return \`\${b}/api/v1/mcp/domains/truth?domain=\${d}\`; }`,
        "src/lib/vnoc-external-api.ts",
      ),
    ).toHaveLength(0);

    expect(
      lintCode(
        `export async function findVnocOwnerMemberId() { return 1; }`,
        "src/lib/network-campaign.ts",
      ),
    ).toHaveLength(0);
  });

  it("allows importing and calling the shared helpers in scripts", () => {
    const messages = lintCode(`
      import { findVnocOwnerMemberId } from "../src/lib/network-campaign";
      import { lookupVnocExternalApi } from "../src/lib/vnoc-external-api";
      const ownerId = await findVnocOwnerMemberId();
      const { vnocDomainId } = await lookupVnocExternalApi("example.com");
    `);
    expect(messages).toHaveLength(0);
  });
});
