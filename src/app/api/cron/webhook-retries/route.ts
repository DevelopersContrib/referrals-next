import { NextRequest, NextResponse } from "next/server";
import { authenticateCron } from "@/lib/api/helpers";
import { retryDueWebhooks } from "@/lib/webhooks";

export const dynamic = "force-dynamic";
// 50 calls, 5 at a time, 10 seconds each at worst.
export const maxDuration = 120;

// GET /api/cron/webhook-retries — sends failed webhook calls again.
export async function GET(req: NextRequest) {
  if (!authenticateCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await retryDueWebhooks()) });
  } catch (e) {
    console.error("webhook-retries failed", e);
    return NextResponse.json({ ok: false, error: "webhook retries failed" }, { status: 500 });
  }
}
