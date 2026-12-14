import { describe, expect, it } from "vitest";
import {
  VNOC_BRAND_RESERVED_CODE,
  domainClaimKeys,
  isPlatformNetworkHost,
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

describe("isPlatformNetworkHost", () => {
  it("treats referrals.com and its hosts as platform network", () => {
    expect(isPlatformNetworkHost("https://www.referrals.com")).toBe(true);
    expect(isPlatformNetworkHost("referrals.com")).toBe(true);
    expect(isPlatformNetworkHost("www.referrals.com")).toBe(true);
    expect(isPlatformNetworkHost("go.referrals.com")).toBe(true);
    expect(isPlatformNetworkHost("mybakery.example")).toBe(false);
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
      expect(r.message).toMatch(/vnoc network/i);
      expect(r.message).toMatch(/admin privileges/i);
    }
  });

  it("blocks a member when the VNOC registry cannot be reached", async () => {
    const r = await memberMayClaimBrandDomain(
      { domain: "handyman.com", isAdmin: false },
      {
        registryLookup: async () => ({ matched: false, unreachable: true }),
        localVnocExists: noLocal,
      },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe(VNOC_BRAND_RESERVED_CODE);
  });

  it("lets a platform admin through when the VNOC registry is unreachable", async () => {
    const r = await memberMayClaimBrandDomain(
      { domain: "handyman.com", isAdmin: true },
      {
        registryLookup: async () => ({ matched: false, unreachable: true }),
        localVnocExists: noLocal,
      },
    );
    expect(r).toEqual({ ok: true });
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

  it("blocks an external member from adding referrals.com even if registry misses it", async () => {
    const r = await memberMayClaimBrandDomain(
      { domain: "www.referrals.com", isAdmin: false },
      { registryLookup: allowRegistry, localVnocExists: noLocal },
    );
    expect(r.ok).toBe(false);
  });

  it("lets a VNOC admin or team member add referrals.com", async () => {
    const r = await memberMayClaimBrandDomain(
      { domain: "referrals.com", isAdmin: true },
      { registryLookup: allowRegistry, localVnocExists: noLocal },
    );
    expect(r).toEqual({ ok: true });
  });
});
