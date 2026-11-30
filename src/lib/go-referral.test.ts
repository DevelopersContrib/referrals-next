import { afterEach, describe, expect, it } from "vitest";
import { resolveGoDestination, safeGoDestination } from "./go-referral";

const ROOT = "https://www.referrals.com";
const network = new Set(["handyman.com", "villahq.com"]);
const isNetwork = async (d: string) => network.has(d);

describe("resolveGoDestination", () => {
  afterEach(() => {
    delete process.env.GO_EXTRA_NETWORK_HOSTS;
  });

  it("forwards to a VNOC network domain and flags it", async () => {
    const r = await resolveGoDestination("https://www.handyman.com/pros?x=1", ROOT, isNetwork);
    expect(r.url.toString()).toBe("https://www.handyman.com/pros?x=1");
    expect(r.networkDomain).toBe("handyman.com");
  });

  it("keeps referrals.com destinations as before (not a network hop)", async () => {
    const r = await resolveGoDestination("https://beta.referrals.com/signup", ROOT, isNetwork);
    expect(r.url.hostname).toBe("beta.referrals.com");
    expect(r.networkDomain).toBeNull();
  });

  it("sends non-network hosts to /signup (no open redirect)", async () => {
    const r = await resolveGoDestination("https://evil.example/phish", ROOT, isNetwork);
    expect(r.url.toString()).toBe(`${ROOT}/signup`);
    expect(r.networkDomain).toBeNull();
  });

  it("rejects look-alike hosts, credentials, odd ports and non-http schemes", async () => {
    for (const raw of [
      "https://handyman.com.evil.example/",
      "https://user:pw@handyman.com/",
      "https://handyman.com:8443/",
      "javascript:alert(1)",
      "not a url",
      "",
    ]) {
      const r = await resolveGoDestination(raw, ROOT, isNetwork);
      expect(r.networkDomain, raw).toBeNull();
      expect(r.url.toString(), raw).toBe(`${ROOT}/signup`);
    }
  });

  it("allows extra staging hosts from env", async () => {
    process.env.GO_EXTRA_NETWORK_HOSTS = "wwwhandyman.com, beta.example.com";
    const r = await resolveGoDestination("https://wwwhandyman.com/", ROOT, async () => false);
    expect(r.networkDomain).toBe("wwwhandyman.com");
  });

  it("treats a failing registry check as not-network", async () => {
    const r = await resolveGoDestination("https://handyman.com/", ROOT, async () => false);
    expect(r.networkDomain).toBeNull();
  });
});

describe("safeGoDestination (unchanged behaviour)", () => {
  it("only allows referrals.com and local hosts", () => {
    expect(safeGoDestination("https://www.referrals.com/p/x", ROOT).hostname).toBe("www.referrals.com");
    expect(safeGoDestination("https://handyman.com/", ROOT).toString()).toBe(`${ROOT}/signup`);
  });
});
