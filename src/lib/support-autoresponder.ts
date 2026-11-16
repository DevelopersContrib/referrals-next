import {
  sendSupportAutoresponder,
  type SupportAutoresponderInput,
} from "@contrib/support-autoresponder";
import { sendAppEmail, rfDefaultFromEmail, emailConfigured } from "@/lib/mail-send";
import { robotOrOwnAddressReason } from "@/lib/support-loop-guard";
import { sendTicketEmail } from "@/lib/support-outbound";

function rfConfig() {
  const support = rfDefaultFromEmail();
  const siteUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    "https://www.referrals.com"
  ).replace(/\/$/, "");

  return {
    siteName: process.env.SUPPORT_AUTORESPONDER_SITE_NAME || "Referrals.com",
    siteUrl,
    fromEmail: support,
    // Customers' replies thread back into their ticket through the support inbox.
    replyToEmail: support,
    supportEmail: support,
    enabled: process.env.SUPPORT_AUTORESPONDER !== "0" && emailConfigured(),
  };
}

/**
 * Autoresponder for a ticket. Sent through the ticket's guarded sender, so it never
 * goes to a robot or our own address and counts toward the ticket's email cap.
 */
export async function sendRfSupportAutoresponder(
  ticketId: number,
  input: SupportAutoresponderInput
): Promise<void> {
  const r = await sendSupportAutoresponder(rfConfig(), input, async (args) => {
    await sendTicketEmail(ticketId, "autoresponder", args);
  });
  if (r.ok === false) console.error("[support-autoresponder] rf failed", r.error);
}

export function queueSupportAutoresponder(ticketId: number, input: SupportAutoresponderInput): void {
  void sendRfSupportAutoresponder(ticketId, input);
}

/** Admin "send a test" button: no ticket, but still never to a robot or our own address. */
export async function sendRfSupportAutoresponderTest(input: SupportAutoresponderInput): Promise<void> {
  const blocked = robotOrOwnAddressReason(input.email);
  if (blocked) throw new Error(`Test autoresponder not sent: ${blocked}`);
  const r = await sendSupportAutoresponder(rfConfig(), input, sendAppEmail);
  if (r.ok === false) throw new Error(r.error);
}
