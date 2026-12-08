import { describe, expect, it } from "vitest";
import {
  htmlContainsVerifyToken,
  verificationMetaTag,
  verificationSnippet,
} from "./domain-verify-snippet";
import { isBrandDomainVerified } from "./domain-verify";

const TOKEN = "a".repeat(32);

describe("htmlContainsVerifyToken", () => {
  it("matches the header script attribute", () => {
    const html = `<html><head>${verificationSnippet(TOKEN)}</head></html>`;
    expect(htmlContainsVerifyToken(html, TOKEN)).toBe(true);
  });

  it("matches the meta tag in either attribute order", () => {
    expect(htmlContainsVerifyToken(`<head>${verificationMetaTag(TOKEN)}</head>`, TOKEN)).toBe(
      true,
    );
    expect(
      htmlContainsVerifyToken(
        `<meta content="${TOKEN}" name="referrals-site-verification">`,
        TOKEN,
      ),
    ).toBe(true);
  });

  it("rejects missing or wrong tokens", () => {
    expect(htmlContainsVerifyToken("<html><head></head></html>", TOKEN)).toBe(false);
    expect(htmlContainsVerifyToken(verificationSnippet("b".repeat(32)), TOKEN)).toBe(false);
    expect(htmlContainsVerifyToken(verificationSnippet(TOKEN), "short")).toBe(false);
  });
});

describe("isBrandDomainVerified", () => {
  it("treats VNOC and stamped brands as verified", () => {
    expect(isBrandDomainVerified({ domain_verified_at: new Date() })).toBe(true);
    expect(isBrandDomainVerified({ in_vnoc: true, domain_verified_at: null })).toBe(true);
    expect(isBrandDomainVerified({ vnoc_id: 9, domain_verified_at: null })).toBe(true);
    expect(isBrandDomainVerified({ domain_verified_at: null })).toBe(false);
  });
});
