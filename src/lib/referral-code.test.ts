import { describe, expect, it } from "vitest";
import { encryptShareCode } from "./encryption";
import { parseReferralCode } from "./referral-code";
import { normalizeEmail } from "./valid-email";

describe("parseReferralCode", () => {
  const code = encryptShareCode("612:4:13717:99");
  const want = { campaignId: 612, socialType: 4, participantId: 13717, invitedEmailId: 99 };

  it("reads a code or the whole share link", () => {
    expect(parseReferralCode(code)).toEqual(want);
    expect(parseReferralCode(` https://www.referrals.com/t/${code}?x=1 `)).toEqual(want);
  });

  it("still reads the older base64 format", () => {
    const old = Buffer.from("612:8:13717").toString("base64");
    expect(parseReferralCode(old)).toMatchObject({ campaignId: 612, participantId: 13717 });
  });

  it("rejects anything else", () => {
    for (const bad of ["", "nope", "%E0%A4%A", null, 5, {}]) {
      expect(parseReferralCode(bad)).toBeNull();
    }
  });
});

describe("normalizeEmail", () => {
  it("trims and lower-cases", () => {
    expect(normalizeEmail(" Sam@Example.com ")).toBe("sam@example.com");
  });
  it("rejects what isn't an address", () => {
    for (const bad of ["not-an-email", "a@b", "a b@c.com", "", null, 5]) {
      expect(normalizeEmail(bad)).toBeNull();
    }
  });
});
