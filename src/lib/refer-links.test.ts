import { beforeEach, describe, expect, it } from "vitest";
import {
  buildReferLink,
  buildSignupReferLink,
  buildGoReferLink,
  isReferLink,
  isVnocAffiliateTracker,
} from "./refer-links";

describe("buildReferLink", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_APP_URL = "https://www.referrals.com";
  });

  it("builds a /go?ref= link with no destination", () => {
    const link = buildReferLink("mortgagerefi.com");
    expect(link).toBe("https://www.referrals.com/go?ref=mortgagerefi.com");
  });

  it("builds a /go?ref=&url= link with a destination", () => {
    const link = buildReferLink("mortgagerefi.com", "https://mortgageiq.com/apply");
    expect(link).toBe(
      "https://www.referrals.com/go?ref=mortgagerefi.com&url=https%3A%2F%2Fmortgageiq.com%2Fapply",
    );
  });

  it("normalizes www. prefix from domain", () => {
    const link = buildReferLink("www.mortgagerefi.com");
    expect(link).toBe("https://www.referrals.com/go?ref=mortgagerefi.com");
  });

  it("normalizes https:// prefix from domain", () => {
    const link = buildReferLink("https://mortgagerefi.com/page");
    expect(link).toBe("https://www.referrals.com/go?ref=mortgagerefi.com");
  });

  it("throws when domain is empty", () => {
    expect(() => buildReferLink("")).toThrow("referrerDomain is required");
  });

  it("ignores empty destination", () => {
    const link = buildReferLink("mortgagerefi.com", "");
    expect(link).toBe("https://www.referrals.com/go?ref=mortgagerefi.com");
  });
});

describe("buildSignupReferLink", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_APP_URL = "https://www.referrals.com";
  });

  it("builds a full signup refer link", () => {
    const link = buildSignupReferLink("mortgagerefi.com");
    expect(link).toContain("/go?ref=mortgagerefi.com&url=");
    expect(link).toContain("signup");
    // via= is inside the encoded destination URL
    const dest = decodeURIComponent(link.split("url=")[1]);
    expect(dest).toContain("via=mortgagerefi.com");
  });
});

describe("buildGoReferLink", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_APP_URL = "https://www.referrals.com";
  });

  it("builds a /go/<domain> link", () => {
    const link = buildGoReferLink("mortgagerefi.com");
    expect(link).toBe("https://www.referrals.com/go/mortgagerefi.com");
  });
});

describe("isReferLink", () => {
  it("accepts referrals.com /go links", () => {
    expect(isReferLink("https://www.referrals.com/go?ref=x")).toBe(true);
    expect(isReferLink("https://referrals.com/go/mortgagerefi.com")).toBe(true);
    expect(isReferLink("https://www.referrals.com/go?ref=x&url=y")).toBe(true);
  });

  it("rejects bare destination URLs", () => {
    expect(isReferLink("https://mortgagerefi.com")).toBe(false);
    expect(isReferLink("https://www.mortgageiq.com/apply")).toBe(false);
  });

  it("rejects go.vnoc.com affiliate tracker", () => {
    expect(isReferLink("https://go.vnoc.com/r/something")).toBe(false);
  });

  it("rejects non-/go paths on referrals.com", () => {
    expect(isReferLink("https://www.referrals.com/signup")).toBe(false);
    expect(isReferLink("https://www.referrals.com/p/mybrand")).toBe(false);
  });
});

describe("isVnocAffiliateTracker", () => {
  it("detects go.vnoc.com/r links", () => {
    expect(isVnocAffiliateTracker("https://go.vnoc.com/r/something")).toBe(true);
    expect(isVnocAffiliateTracker("https://go.vnoc.com/r")).toBe(true);
  });

  it("rejects referrals.com links", () => {
    expect(isVnocAffiliateTracker("https://www.referrals.com/go?ref=x")).toBe(false);
  });

  it("handles invalid URLs gracefully", () => {
    expect(isVnocAffiliateTracker("not-a-url")).toBe(false);
  });
});
