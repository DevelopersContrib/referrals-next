import { describe, expect, it } from "vitest";
import { SLUG_ROOT_MAX_LENGTH, slugifyDomain } from "./brand-slug";

describe("slugifyDomain", () => {
  it("converts dots to hyphens and lowercases domains", () => {
    expect(slugifyDomain("mortgagerefi.com")).toBe("mortgagerefi-com");
    expect(slugifyDomain("MortgageIQ.com")).toBe("mortgageiq-com");
    expect(slugifyDomain("sub.domain.co.uk")).toBe("sub-domain-co-uk");
  });

  it("strips leading www. and trims non-alphanumeric edges", () => {
    expect(slugifyDomain("www.mortgagerefi.com")).toBe("mortgagerefi-com");
    expect(slugifyDomain(".mortgagerefi.com.")).toBe("mortgagerefi-com");
  });

  it("caps length at SLUG_ROOT_MAX_LENGTH", () => {
    const longDomain = `${"a".repeat(120)}.com`;
    expect(slugifyDomain(longDomain).length).toBeLessThanOrEqual(
      SLUG_ROOT_MAX_LENGTH,
    );
  });
});
