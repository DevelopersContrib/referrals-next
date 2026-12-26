import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { webhookSecret, webhookUrlProblem } from "@/lib/webhooks";
import {
  authenticateApiKey,
  apiSuccess,
  apiError,
  handleCors,
  parseId,
  readJsonBody,
  invalidJsonError,
} from "@/lib/api/helpers";

export async function OPTIONS() {
  return handleCors();
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ webhookId: string }> }
) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const { webhookId } = await params;
    const id = parseId(webhookId);
    if (id === null) {
      return apiError("Webhook not found", 404);
    }

    const existing = await prisma.member_zapier.findFirst({
      where: { id, member_id: memberId },
    });

    if (!existing) {
      return apiError("Webhook not found", 404);
    }

    const parsed = await readJsonBody(req);
    if (!parsed.ok) return invalidJsonError();
    const body = parsed.body;
    const { link, message, campaign_id } = body;

    const problem = link === undefined ? null : webhookUrlProblem(link);
    if (problem) return apiError(problem, 400);

    const updated = await prisma.member_zapier.update({
      where: { id },
      data: {
        ...(link !== undefined && { link }),
        ...(message !== undefined && { message }),
        ...(campaign_id !== undefined && { campaign_id }),
      },
    });

    return apiSuccess({ ...updated, secret: webhookSecret(updated) });
  } catch (error) {
    console.error("Update webhook error:", error);
    return apiError("Internal server error", 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ webhookId: string }> }
) {
  try {
    const memberId = await authenticateApiKey(req);
    if (!memberId) {
      return apiError("Invalid or missing API key", 401);
    }

    const { webhookId } = await params;
    const id = parseId(webhookId);
    if (id === null) {
      return apiError("Webhook not found", 404);
    }

    const existing = await prisma.member_zapier.findFirst({
      where: { id, member_id: memberId },
    });

    if (!existing) {
      return apiError("Webhook not found", 404);
    }

    await prisma.member_zapier.delete({ where: { id } });

    return apiSuccess({ message: "Webhook deleted successfully" });
  } catch (error) {
    console.error("Delete webhook error:", error);
    return apiError("Internal server error", 500);
  }
}
