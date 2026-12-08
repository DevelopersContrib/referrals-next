import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyUnsubscribeToken } from "@/lib/email-unsubscribe";
import { unsubscribeFromFollowups } from "@/lib/unpaid-followup";

/**
 * "Stop these reminders" link in the unpaid-brand reminder emails.
 * Signed per member + email (no login). GET shows a confirmation page;
 * POST is the one-click form some mail apps use.
 */
async function handle(req: NextRequest): Promise<{ ok: boolean; status: number }> {
  const sp = req.nextUrl.searchParams;
  const memberId = Number(sp.get("m"));
  const email = (sp.get("e") || "").trim();
  const t = sp.get("t") || "";
  if (!Number.isInteger(memberId) || memberId <= 0 || !email || !verifyUnsubscribeToken(memberId, email, t)) {
    return { ok: false, status: 400 };
  }
  const member = await prisma.members.findUnique({ where: { id: memberId }, select: { email: true } });
  if (!member || member.email.trim().toLowerCase() !== email.toLowerCase()) {
    return { ok: false, status: 400 };
  }
  await unsubscribeFromFollowups(prisma, memberId);
  return { ok: true, status: 200 };
}

function page(ok: boolean): string {
  const msg = ok
    ? "Done. We won't send you any more reminders about publishing your brand."
    : "This link isn't valid. If you keep getting reminders, reply to one and we'll stop them.";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Referrals.com</title></head>
<body style="margin:0;background:#f5f5f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="max-width:480px;margin:64px auto;padding:32px;background:#fff;border:1px solid #e7e5e4;border-radius:16px;text-align:center;">
<h1 style="margin:0 0 12px;font-size:22px;color:#1c1917;">${ok ? "You're unsubscribed" : "Something's off"}</h1>
<p style="margin:0 0 20px;font-size:16px;line-height:1.6;color:#44403c;">${msg}</p>
<a href="https://www.referrals.com" style="color:#ff646c;font-weight:700;text-decoration:none;">Referrals.com</a>
</div></body></html>`;
}

export async function GET(req: NextRequest) {
  try {
    const { ok, status } = await handle(req);
    return new NextResponse(page(ok), { status, headers: { "content-type": "text/html; charset=utf-8" } });
  } catch (err) {
    console.error("[unsubscribe-reminders] failed:", err);
    return new NextResponse(page(false), { status: 500, headers: { "content-type": "text/html; charset=utf-8" } });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { ok, status } = await handle(req);
    return NextResponse.json({ ok }, { status });
  } catch (err) {
    console.error("[unsubscribe-reminders] failed:", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
