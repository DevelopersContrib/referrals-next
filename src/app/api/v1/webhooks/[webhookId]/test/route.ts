import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiError, apiSuccess, authenticateApiKey, handleCors, parseId } from "@/lib/api/helpers";
import { postWebhook } from "@/lib/webhooks";

export async function OPTIONS() {
  return handleCors();
}

/** Send one signed test event now and report what the receiver answered. */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ webhookId: string }> },
) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) return apiError("Invalid or missing API key", 401);
    const id = parseId((await params).webhookId);
    const webhook =
      id === null
        ? null
        : await prisma.member_zapier.findFirst({ where: { id, member_id: memberId } });
    if (!webhook) return apiError("Webhook not found", 404);

    const eventId = `evt_test_${Date.now()}`;
    const result = await postWebhook(webhook, {
      eventId,
      type: "test",
      attempt: 1,
      body: JSON.stringify({
        id: eventId,
        type: "test",
        timestamp: new Date().toISOString(),
        data: { message: "This is a test webhook from Referrals.com" },
      }),
    });
    return apiSuccess({
      event_id: eventId,
      delivered: result.ok,
      response_status: result.status ?? null,
      error: result.error ?? null,
    });
  } catch (error) {
    console.error("Test webhook error:", error);
    return apiError("Internal server error", 500);
  }
}
