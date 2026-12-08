import { describe, expect, it } from "vitest";
import {
  VNOC_BRAND_RESERVED_CODE,
  domainClaimKeys,
  memberMayClaimBrandDomain,
} from "./vnoc-brand-claim";

const denyRegistry = async () => ({ matched: true });
const allowRegistry = async () => ({ matched: false });
const noLocal = async () => false;
const hasLocal = async () => true;

describe("domainClaimKeys", () => {
  it("normalizes www and protocol to bare + www variants", () => {
    expect(domainClaimKeys("https://www.Handyman.com/pros")).toEqual([
      "handyman.com",
      "www.handyman.com",
    ]);
  });
});

describe("memberMayClaimBrandDomain", () => {
  it("lets a platform admin claim a VNOC portfolio domain", async () => {
    const r = await memberMayClaimBrandDomain(
      { domain: "handyman.com", isAdmin: true },
      { registryLookup: denyRegistry, localVnocExists: hasLocal },
    );
    expect(r).toEqual({ ok: true });
  });

  it("blocks a member when the domain is in the VNOC registry", async () => {
    const r = await memberMayClaimBrandDomain(
      { domain: "www.handyman.com", isAdmin: false },
      { registryLookup: denyRegistry, localVnocExists: noLocal },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe(VNOC_BRAND_RESERVED_CODE);
      expect(r.message).toMatch(/network brand/i);
    }
  });

  it("blocks a member when a local network brand already exists", async () => {
    const r = await memberMayClaimBrandDomain(
      { domain: "villahq.com", isAdmin: false },
      { registryLookup: allowRegistry, localVnocExists: hasLocal },
    );
    expect(r.ok).toBe(false);
  });

  it("allows a member to add their own non-network domain", async () => {
    const r = await memberMayClaimBrandDomain(
      { domain: "mybakery.example", isAdmin: false },
      { registryLookup: allowRegistry, localVnocExists: noLocal },
    );
    expect(r).toEqual({ ok: true });
  });
});
