import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { webhookSecret, webhookUrlProblem } from "@/lib/webhooks";
import {
  authenticateApiKey,
  apiSuccess,
  apiError,
  handleCors,
  getPagination,
  readJsonBody,
  invalidJsonError,
} from "@/lib/api/helpers";

export async function OPTIONS() {
  return handleCors();
}

export async function GET(req: NextRequest) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const { page, limit, skip } = getPagination(req);

    const [webhooks, total] = await Promise.all([
      prisma.member_zapier.findMany({
        where: { member_id: memberId },
        orderBy: { id: "desc" },
        skip,
        take: limit,
      }),
      prisma.member_zapier.count({ where: { member_id: memberId } }),
    ]);

    return apiSuccess({
      webhooks: webhooks.map((w) => ({ ...w, secret: webhookSecret(w) })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("List webhooks error:", error);
    return apiError("Internal server error", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const parsed = await readJsonBody(req);
    if (!parsed.ok) return invalidJsonError();
    const body = parsed.body;
    const { link, message, campaign_id } = body;

    const problem = webhookUrlProblem(link);
    if (problem) return apiError(problem, 400);

    const webhook = await prisma.member_zapier.create({
      data: {
        member_id: memberId,
        link,
        message: message || null,
        campaign_id: campaign_id || null,
      },
    });

    return apiSuccess({ ...webhook, secret: webhookSecret(webhook) }, 201);
  } catch (error) {
    console.error("Create webhook error:", error);
    return apiError("Internal server error", 500);
  }
}
