import { NextRequest } from "next/server";
import { describe, it, expect } from "vitest";
import { GET, HEAD, OPTIONS, POST } from "./route";

function makeRequest(method = "GET", host = "referrals.com"): NextRequest {
  return new NextRequest(`https://${host}/api/x402`, {
    method,
    headers: { host },
  });
}

describe("/api/x402 pending stub", () => {
  it("shares a single handler across GET, HEAD, OPTIONS, and POST", () => {
    expect(HEAD).toBe(GET);
    expect(OPTIONS).toBe(GET);
    expect(POST).toBe(GET);
  });

  it("GET returns 402 JSON with pending_offer and empty accepts", async () => {
    const res = GET(makeRequest("GET"));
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

  it("strips www. and port from host", async () => {
    const res = GET(makeRequest("GET", "www.referrals.com:3000"));
    const body = await res.json();
    expect(body.host).toBe("referrals.com");
  });

  it("falls back to request URL hostname when host header is absent", async () => {
    const req = new NextRequest("https://www.referrals.com/api/x402");
    const res = GET(req);
    const body = await res.json();
    expect(body.host).toBe("referrals.com");
  });

  it("HEAD returns 402", () => {
    const res = HEAD(makeRequest("HEAD"));
    expect(res.status).toBe(402);
  });

  it("OPTIONS returns 402 with CORS headers", () => {
    const res = OPTIONS(makeRequest("OPTIONS"));
    expect(res.status).toBe(402);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-headers")).toContain(
      "X-PAYMENT",
    );
  });

  it("POST returns 402", async () => {
    const res = POST(makeRequest("POST"));
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(body.status).toBe("pending_offer");
  });

  it("sets no-store cache-control", () => {
    const res = GET(makeRequest("GET"));
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("content-type is application/json", () => {
    const res = GET(makeRequest("GET"));
    expect(res.headers.get("content-type")).toBe(
      "application/json; charset=utf-8",
    );
  });
});
