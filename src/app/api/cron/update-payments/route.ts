import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authenticateCron } from "@/lib/api/helpers";
import { syncPaypalAgreement } from "@/lib/billing-activation";

export async function GET(req: NextRequest) {
  if (!authenticateCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const memberPlans = await prisma.member_plan.findMany({
      where: { paypal_agreement_id: { not: null }, agreement_cancel: null },
      select: { paypal_agreement_id: true },
    });
    const urlPlans = await prisma.url_plan.findMany({
      where: { paypal_agreement_id: { not: null }, agreement_cancel: null },
      select: { paypal_agreement_id: true },
    });

    const agreementIds = [
      ...new Set(
        [...memberPlans, ...urlPlans]
          .map((row) => row.paypal_agreement_id)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    let updated = 0;
    let failed = 0;
    let extended = 0;
    let markedNotFound = 0;

    for (const agreementId of agreementIds) {
      try {
        const result = await syncPaypalAgreement(agreementId);
        if (!result.status) {
          failed++;
          continue;
        }
        if (result.status === "NOT_FOUND") {
          markedNotFound++;
        }
        if (result.extended) extended++;
        updated++;
      } catch (err) {
        console.error(`Failed to sync PayPal agreement ${agreementId}:`, err);
        failed++;
      }
    }

    return NextResponse.json({
      success: true,
      total_plans: agreementIds.length,
      updated,
      failed,
      extended,
      marked_not_found: markedNotFound,
    });
  } catch (error) {
    console.error("Update payments cron error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
