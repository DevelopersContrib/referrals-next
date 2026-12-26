import { prisma } from "@/lib/prisma";
import { verifyUnsubscribeToken } from "@/lib/email-unsubscribe";
import { unsubscribeFromFollowups } from "@/lib/unpaid-followup";

export type UnsubscribeParams = { m?: string | null; e?: string | null; t?: string | null };

/** Member id for a signed unsubscribe link, or null when the link isn't valid. */
export async function memberFromUnsubscribeLink(p: UnsubscribeParams): Promise<number | null> {
  const memberId = Number(p.m);
  const email = (p.e || "").trim();
  if (!Number.isInteger(memberId) || memberId <= 0 || !email) return null;
  if (!verifyUnsubscribeToken(memberId, email, p.t || "")) return null;
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { email: true },
  });
  return member?.email?.trim().toLowerCase() === email.toLowerCase() ? memberId : null;
}

/** Stops product tips, onboarding emails and the publish reminders. */
export async function unsubscribeMember(memberId: number): Promise<void> {
  await prisma.engagement_enrollments.updateMany({
    where: { domain_key: "referrals", user_id: memberId },
    data: { status: "unsubscribed", next_at: null },
  });
  await unsubscribeFromFollowups(prisma, memberId);
}
