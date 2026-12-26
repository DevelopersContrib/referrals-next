import { NextRequest } from "next/server";
import {
  apiError,
  apiFailure,
  apiSuccess,
  authenticateApiKey,
  handleCors,
  invalidJsonError,
  readJsonBody,
} from "@/lib/api/helpers";
import { recordSale } from "@/lib/campaign-sale";

export async function OPTIONS() {
  return handleCors();
}

/**
 * POST /v1/sales
 * Tell us an order was paid; the referrer is rewarded every time.
 * Repeating the same order_id is safe.
 */
export async function POST(req: NextRequest) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) return apiError("Invalid or missing API key", 401);

    const parsed = await readJsonBody(req);
    if (!parsed.ok || !parsed.body || typeof parsed.body !== "object") return invalidJsonError();

    const sale = await recordSale(memberId, parsed.body);
    if (!sale.ok) return apiFailure(sale.error, sale.httpStatus, { code: sale.code });

    return apiSuccess(
      {
        message: sale.message,
        order_id: sale.orderId,
        duplicate: sale.duplicate,
        referrer_id: sale.referrerId,
        buyer_id: sale.buyerId,
        reward_id: sale.rewardId,
        ...(sale.reward ? { reward: sale.reward } : {}),
      },
      sale.created ? 201 : 200,
    );
  } catch (error) {
    console.error("Record sale error:", error);
    return apiError("Internal server error", 500);
  }
}
