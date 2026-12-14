import { NextRequest } from "next/server";

const FACILITATOR = "https://www.paydirect.com";

function normalizeHost(req: NextRequest): string {
  const url = new URL(req.url);
  return (req.headers.get("host") || url.hostname)
    .toLowerCase()
    .replace(/:\d+$/, "")
    .replace(/^www\./, "");
}

function pendingResponse(host: string) {
  const body = {
    x402Version: 1,
    status: "pending_offer",
    host,
    network: "base",
    asset: "USDC",
    accepts: [],
    payTo: null,
    facilitator: FACILITATOR,
    note: "No paid agent product and no PayDirect wallet yet. Route is live; accepts stays empty.",
  };

  return new Response(JSON.stringify(body), {
    status: 402,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-allow-headers":
        "X-PAYMENT, PAYMENT-SIGNATURE, Content-Type",
    },
  });
}

export function GET(req: NextRequest) {
  return pendingResponse(normalizeHost(req));
}

export function HEAD(req: NextRequest) {
  return pendingResponse(normalizeHost(req));
}

export function OPTIONS(req: NextRequest) {
  return pendingResponse(normalizeHost(req));
}

export function POST(req: NextRequest) {
  return pendingResponse(normalizeHost(req));
}
