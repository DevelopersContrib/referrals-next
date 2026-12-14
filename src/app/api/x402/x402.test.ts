import { describe, it, expect } from "vitest";
import { GET, HEAD, OPTIONS, POST } from "./route";

function fakeReq(method = "GET", host = "referrals.com"): any {
  return {
    method,
    url: `https://${host}/api/x402`,
    headers: new Headers({ host }),
  };
}

describe("/api/x402 pending stub", () => {
  it("GET returns 402 JSON with pending_offer and empty accepts", async () => {
    const res = GET(fakeReq("GET"));
    expect(res.status).toBe(402);

    const body = await res.json();
    expect(body.x402Version).toBe(1);
    expect(body.status).toBe("pending_offer");
    expect(body.host).toBe("referrals.com");
    expect(body.network).toBe("base");
    expect(body.asset).toBe("USDC");
    expect(body.accepts).toEqual([]);
    expect(body.payTo).toBeNull();
    expect(body.facilitator).toBe("https://www.paydirect.com");
  });

  it("strips www. from host", async () => {
    const res = GET(fakeReq("GET", "www.referrals.com"));
    const body = await res.json();
    expect(body.host).toBe("referrals.com");
  });

  it("HEAD returns 402", () => {
    const res = HEAD(fakeReq("HEAD"));
    expect(res.status).toBe(402);
  });

  it("OPTIONS returns 402 with CORS headers", () => {
    const res = OPTIONS(fakeReq("OPTIONS"));
    expect(res.status).toBe(402);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-headers")).toContain(
      "X-PAYMENT",
    );
  });

  it("POST returns 402", async () => {
    const res = POST(fakeReq("POST"));
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(body.status).toBe("pending_offer");
  });

  it("sets no-store cache-control", () => {
    const res = GET(fakeReq("GET"));
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("content-type is application/json", () => {
    const res = GET(fakeReq("GET"));
    expect(res.headers.get("content-type")).toBe(
      "application/json; charset=utf-8",
    );
  });
});
