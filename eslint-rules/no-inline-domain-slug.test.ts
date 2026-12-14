import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { noInlineDomainSlug } from "./no-inline-domain-slug.mjs";

function lintCode(code: string) {
  const linter = new Linter({ configType: "flat" });
  return linter.verify(code, [
    {
      files: ["**/*.ts", "**/*.js"],
      plugins: {
        local: { rules: { "no-inline-domain-slug": noInlineDomainSlug } },
      },
      rules: { "local/no-inline-domain-slug": "error" },
    },
  ]);
}

describe("local/no-inline-domain-slug", () => {
  it("flags domain.replace(/\\./g, '-') and replaceAll('.', '-')", () => {
    const messages = lintCode(`
      const a = domain.replace(/\\./g, "-");
      const b = domain.replaceAll(".", "-");
    `);
    expect(messages).toHaveLength(2);
    expect(messages[0].message).toContain("slugifyDomain");
    expect(messages[1].message).toContain("slugifyDomain");
  });

  it("allows slugifyDomain and unrelated replace calls", () => {
    const messages = lintCode(`
      import { slugifyDomain } from "@/lib/brand-slug";
      const slug = slugifyDomain(domain);
      const clean = domain.replace(/^www\\./, "");
    `);
    expect(messages).toHaveLength(0);
  });
});
