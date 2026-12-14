import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { noOutboundHrefFallback } from "./no-outbound-href-fallback.mjs";

function lintCode(code: string) {
  const linter = new Linter({ configType: "flat" });
  return linter.verify(code, [
    {
      files: ["**/*.ts", "**/*.tsx", "**/*.js"],
      plugins: {
        local: {
          rules: { "no-outbound-href-fallback": noOutboundHrefFallback },
        },
      },
      rules: { "local/no-outbound-href-fallback": "error" },
    },
  ]);
}

describe("local/no-outbound-href-fallback", () => {
  it("flags ?? and || caller-side fallbacks on outboundBrandHref", () => {
    const messages = lintCode(`
      const a = outboundBrandHref(brand) ?? brand.url;
      const b = outboundBrandHref(brand) || brand.url;
    `);
    expect(messages).toHaveLength(2);
    expect(messages[0].message).toContain("Remove the caller-side ?? fallback");
    expect(messages[1].message).toContain("Remove the caller-side || fallback");
  });

  it("allows direct outboundBrandHref(brand) calls", () => {
    const messages = lintCode(`
      const href = outboundBrandHref(brand);
      const shown = href ? href : null;
    `);
    expect(messages).toHaveLength(0);
  });
});
