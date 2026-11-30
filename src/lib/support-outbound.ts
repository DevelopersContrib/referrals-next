/**
 * Every email the support system sends about a ticket goes through sendTicketEmail:
 *
 * - never to a robot address or one of our own (routed) domains;
 * - at most OUTBOUND_PER_HOUR / OUTBOUND_PER_DAY automatic emails per ticket
 *   (autoresponder, AI replies and staff notifications combined). Past the cap the
 *   message is still on the ticket, nothing is sent, and the ticket is handed to a human.
 *
 * Each send is recorded as an internal "system" message on the ticket, so the count
 * holds across serverless instances.
 */
import { prisma } from "@/lib/prisma";
import type { AppSendEmailArgs } from "@contrib/mail";
import { sendAppEmail } from "@/lib/mail-send";
import { robotOrOwnAddressReason, staffNotifyEmail } from "@/lib/support-loop-guard";

export const OUTBOUND_PER_HOUR = 3;
export const OUTBOUND_PER_DAY = 10;
export const OUTBOUND_MARK = "[outbound email]";
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const CAP_REASON = "Outbound email cap reached (loop guard): needs a human";

export type TicketEmailKind = "autoresponder" | "ai_reply" | "staff_reply" | "staff_notify";

/** Pure cap check over earlier send times. */
export function outboundCapReason(sentAt: Date[], now = new Date()): "hour" | "day" | null {
  const t = now.getTime();
  const lastDay = sentAt.filter((d) => t - d.getTime() < DAY);
  if (lastDay.length >= OUTBOUND_PER_DAY) return "day";
  if (lastDay.filter((d) => t - d.getTime() < HOUR).length >= OUTBOUND_PER_HOUR) return "hour";
  return null;
}

async function recentSends(ticketId: number): Promise<Date[]> {
  const rows = await prisma.support_ticket_messages.findMany({
    where: {
      ticket_id: ticketId,
      author_type: "system",
      is_internal: true,
      body: { startsWith: OUTBOUND_MARK },
      created_at: { gte: new Date(Date.now() - DAY) },
    },
    select: { created_at: true },
  });
  return rows.map((r) => r.created_at);
}

/** Hand the ticket to a human (once) when the cap stops its emails. */
async function markNeedsHuman(ticketId: number): Promise<void> {
  await prisma.support_tickets.updateMany({
    where: {
      id: ticketId,
      status: { not: "spam" },
      OR: [{ escalation_reason: null }, { escalation_reason: { not: CAP_REASON } }],
    },
    data: {
      status: "waiting_on_staff",
      ai_handling: false,
      escalated_at: new Date(),
      escalation_reason: CAP_REASON,
    },
  });
}

/** True when the ticket already hit its automatic-email cap (skip AI turns etc.). */
export async function ticketOutboundBlocked(ticketId: number): Promise<boolean> {
  const capped = outboundCapReason(await recentSends(ticketId));
  if (capped) await markNeedsHuman(ticketId);
  return capped !== null;
}

/**
 * Send one email about a ticket. Returns true when sent. Never throws.
 * Human staff replies (kind "staff_reply") are counted but not capped.
 */
export async function sendTicketEmail(
  ticketId: number,
  kind: TicketEmailKind,
  args: AppSendEmailArgs
): Promise<boolean> {
  try {
    // The configured staff inbox may be on our own domain (admin@referrals.com); nothing else is.
    const toStaff = kind === "staff_notify" && args.to.trim().toLowerCase() === staffNotifyEmail();
    const blocked = toStaff ? null : robotOrOwnAddressReason(args.to);
    if (blocked) {
      console.warn(`[support-outbound] ${kind} for ticket ${ticketId} not sent: ${blocked}`);
      return false;
    }

    if (kind !== "staff_reply") {
      const capped = outboundCapReason(await recentSends(ticketId));
      if (capped) {
        console.warn(`[support-outbound] ${kind} for ticket ${ticketId} not sent: per-${capped} cap`);
        await markNeedsHuman(ticketId);
        return false;
      }
    }

    // Record first, so concurrent sends see it.
    await prisma.support_ticket_messages.create({
      data: {
        ticket_id: ticketId,
        author_type: "system",
        body: `${OUTBOUND_MARK} ${kind}: ${args.subject.slice(0, 160)}`,
        is_internal: true,
      },
    });
    await sendAppEmail(args);
    return true;
  } catch (err) {
    console.error(`[support-outbound] ${kind} for ticket ${ticketId} failed:`, err);
    return false;
  }
}
