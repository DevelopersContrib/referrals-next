import { prisma } from "@/lib/prisma";
import { queueSupportAutoresponder } from "@/lib/support-autoresponder";
import { rfDefaultFromEmail } from "@/lib/mail-send";
import {
  inboundIgnoreReason,
  staffNotifyEmail,
  type InboundHeaders,
} from "@/lib/support-loop-guard";
import { sendTicketEmail, ticketOutboundBlocked } from "@/lib/support-outbound";
import { AI_TURN_CAP, RF_SITE } from "@/lib/support-types";
import { queueAiTurn } from "@/lib/support-tickets";
import { postVnocSupportCase } from "@/lib/vnoc-attribution";
import { supportSpamReason } from "@/lib/support-spam";

export { RF_SITE };

const PUBLIC_ID_RE = /\bRF-(\d+)\b/i;

export async function allocateSupportPublicId(): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const n = 1000 + Math.floor(Math.random() * 900000);
    const publicId = `RF-${n}`;
    const exists = await prisma.support_tickets.findUnique({
      where: { public_id: publicId },
      select: { id: true },
    });
    if (!exists) return publicId;
  }
  throw new Error("Could not allocate support public id");
}

export function extractPublicId(subject: string): string | null {
  const m = subject.match(PUBLIC_ID_RE);
  return m ? `RF-${m[1]}` : null;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function escHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .trim();
}

async function resolveMember(email: string) {
  return prisma.members.findFirst({
    where: { email: normalizeEmail(email) },
    select: { id: true, name: true, email: true, plan_id: true, plan_expiry: true },
  });
}

function aiEnabled(): boolean {
  return (
    process.env.SUPPORT_AI_ENABLED !== "0" &&
    Boolean(process.env.OPENAI_API_KEY?.trim())
  );
}

export async function createContactFormTicket(input: {
  name: string;
  email: string;
  message: string;
}): Promise<{ publicId: string; ticketId: number }> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim().slice(0, 120);
  const subject = "Contact form message";
  const body = input.message.trim().slice(0, 8000) || "(empty message)";

  const member = await resolveMember(email);
  const publicId = await allocateSupportPublicId();
  const now = new Date();
  const spamReason = supportSpamReason({
    email,
    name,
    subject,
    body,
    source: "contact_form",
  });
  const useAi = !spamReason && aiEnabled();

  const ticket = await prisma.support_tickets.create({
    data: {
      public_id: publicId,
      member_id: member?.id ?? null,
      requester_email: email,
      requester_name: name || member?.name || null,
      source: "contact_form",
      site: RF_SITE,
      subject,
      category: "other",
      priority: "normal",
      status: spamReason ? "spam" : useAi ? "open" : "waiting_on_staff",
      ai_handling: useAi,
      ai_turn_count: 0,
      escalation_reason: spamReason ? `auto_spam:${spamReason}` : null,
      last_message_at: now,
      messages: {
        create: {
          author_type: "email",
          author_id: member?.id ?? null,
          body,
          is_internal: false,
        },
      },
    },
  });

  if (spamReason) {
    return { publicId, ticketId: ticket.id };
  }

  // Ops alert goes to the staff inbox, never back into the routed support inbox.
  const staffTo = staffNotifyEmail();
  if (staffTo) {
    void sendTicketEmail(ticket.id, "staff_notify", {
      from: rfDefaultFromEmail(),
      fromName: "Referrals.com Support",
      to: staffTo,
      replyTo: email,
      subject: `[Referrals.com] Contact: ${name} [${publicId}]`,
      text: `Name: ${name}\nEmail: ${email}\nTicket: ${publicId}\n\n${body}`,
      html: `<p><strong>${escHtml(name)}</strong> &lt;${escHtml(email)}&gt;</p><p>Ticket: ${publicId}</p><pre>${escHtml(body)}</pre>`,
    });
  }

  queueSupportAutoresponder(ticket.id, {
    name,
    email,
    subject,
    message: body,
    reference: publicId,
  });

  void postVnocSupportCase(`ticket:${publicId}`);

  if (useAi) queueAiTurn(ticket.id);

  return { publicId, ticketId: ticket.id };
}

/** Append inbound email to an open ticket; keep AI on until escalate / turn cap. */
async function appendInboundToTicket(input: {
  ticket: {
    id: number;
    public_id: string;
    status: string;
    ai_handling: boolean;
    ai_turn_count: number;
    escalated_at: Date | null;
    member_id: number | null;
    requester_email: string | null;
    requester_name: string | null;
  };
  memberId: number | null;
  fromEmail: string;
  fromName: string | null;
  body: string;
}): Promise<IngestResult> {
  const { ticket, memberId, fromEmail, fromName, body } = input;
  const alreadySpam = ticket.status === "spam";
  const inboundSpam = supportSpamReason({
    email: fromEmail,
    name: fromName,
    subject: ticket.public_id,
    body,
    source: "inbound_email",
  });
  const markSpam = alreadySpam || Boolean(inboundSpam);
  // Past the email cap the message is still recorded, but nothing is sent (ticket goes to a human).
  const capped = markSpam ? false : await ticketOutboundBlocked(ticket.id);
  const keepAi =
    !markSpam &&
    !capped &&
    aiEnabled() &&
    !ticket.escalated_at &&
    ticket.ai_handling &&
    ticket.ai_turn_count < AI_TURN_CAP;

  await prisma.$transaction([
    prisma.support_ticket_messages.create({
      data: {
        ticket_id: ticket.id,
        author_type: "email",
        author_id: memberId,
        body,
        is_internal: false,
      },
    }),
    prisma.support_tickets.update({
      where: { id: ticket.id },
      data: {
        status: markSpam ? "spam" : keepAi ? "open" : "waiting_on_staff",
        ai_handling: keepAi,
        last_message_at: new Date(),
        requester_email: ticket.requester_email || fromEmail,
        requester_name: ticket.requester_name || fromName,
        member_id: ticket.member_id ?? memberId,
        ...(inboundSpam && !alreadySpam
          ? { escalation_reason: `auto_spam:${inboundSpam}` }
          : {}),
      },
    }),
  ]);

  // When capped, ticketOutboundBlocked already handed the ticket to a human: send nothing.
  if (!markSpam && !capped) {
    if (keepAi) {
      queueAiTurn(ticket.id);
    } else {
      const { notifySupportCustomerReply } = await import("@/lib/support-ticket-notify");
      void notifySupportCustomerReply(ticket.id).catch(() => {});
    }
  }

  return { publicId: ticket.public_id, created: false, ticketId: ticket.id };
}

export type IngestResult =
  | { ignored?: false; publicId: string; created: boolean; ticketId: number }
  | { ignored: true; reason: string };

/** Max new tickets auto-created from one sender address per hour. */
export const NEW_TICKETS_PER_SENDER_PER_HOUR = 1;

export async function ingestInboundSupportEmail(input: {
  fromEmail: string;
  fromName?: string;
  subject: string;
  textBody?: string;
  htmlBody?: string;
  /** Raw inbound headers (auto-submitted, precedence, list-id, return-path, ...). */
  headers?: InboundHeaders;
  /** Envelope MAIL FROM; empty means a bounce. Undefined when the worker didn't send it. */
  envelopeFrom?: string;
}): Promise<IngestResult> {
  const fromEmail = normalizeEmail(input.fromEmail);
  if (!fromEmail) throw new Error("fromEmail is required");

  const subject = (input.subject || "(no subject)").trim().slice(0, 200);

  // Loop guard: bounces, robots, auto-replies and our own mail never touch a ticket.
  const ignore = inboundIgnoreReason({
    fromEmail,
    subject,
    headers: input.headers,
    envelopeFrom: input.envelopeFrom,
  });
  if (ignore) {
    console.warn(`[support-inbound] ignored ${fromEmail}: ${ignore}`);
    return { ignored: true, reason: ignore };
  }
  const body = (input.textBody || stripHtml(input.htmlBody || "") || "(empty message)")
    .trim()
    .slice(0, 12000);

  const member = await resolveMember(fromEmail);
  const fromName =
    (input.fromName || "").trim().slice(0, 120) || member?.name || null;

  const matchedId = extractPublicId(subject);
  if (matchedId) {
    const existing = await prisma.support_tickets.findFirst({
      where: { public_id: matchedId, site: RF_SITE },
    });
    if (existing && existing.status !== "closed") {
      return appendInboundToTicket({
        ticket: existing,
        memberId: member?.id ?? null,
        fromEmail,
        fromName,
        body,
      });
    }
  }

  const recent = await prisma.support_tickets.findFirst({
    where: {
      site: RF_SITE,
      requester_email: fromEmail,
      status: { in: ["open", "waiting_on_staff", "waiting_on_contractor", "spam"] },
      last_message_at: { gte: new Date(Date.now() - 14 * 86400000) },
    },
    orderBy: { last_message_at: "desc" },
  });

  if (recent) {
    return appendInboundToTicket({
      ticket: recent,
      memberId: member?.id ?? null,
      fromEmail,
      fromName,
      body,
    });
  }

  const createdLastHour = await prisma.support_tickets.count({
    where: {
      site: RF_SITE,
      source: "inbound_email",
      requester_email: fromEmail,
      created_at: { gte: new Date(Date.now() - 3600_000) },
    },
  });
  if (createdLastHour >= NEW_TICKETS_PER_SENDER_PER_HOUR) {
    console.warn(`[support-inbound] ignored ${fromEmail}: new-ticket rate limit`);
    return { ignored: true, reason: "sender_new_ticket_rate_limit" };
  }

  const publicId = await allocateSupportPublicId();
  const now = new Date();
  const cleanSubject = subject.replace(/^Re:\s*/i, "").slice(0, 200) || "Inbound email";
  const spamReason = supportSpamReason({
    email: fromEmail,
    name: fromName,
    subject: cleanSubject,
    body,
    source: "inbound_email",
  });
  const useAi = !spamReason && aiEnabled();
  const ticket = await prisma.support_tickets.create({
    data: {
      public_id: publicId,
      member_id: member?.id ?? null,
      requester_email: fromEmail,
      requester_name: fromName,
      source: "inbound_email",
      site: RF_SITE,
      subject: cleanSubject,
      category: "other",
      priority: "normal",
      status: spamReason ? "spam" : useAi ? "open" : "waiting_on_staff",
      ai_handling: useAi,
      ai_turn_count: 0,
      escalation_reason: spamReason ? `auto_spam:${spamReason}` : null,
      last_message_at: now,
      messages: {
        create: {
          author_type: "email",
          author_id: member?.id ?? null,
          body,
          is_internal: false,
        },
      },
    },
  });

  if (spamReason) {
    return { publicId, created: true, ticketId: ticket.id };
  }

  queueSupportAutoresponder(ticket.id, {
    name: fromName || "there",
    email: fromEmail,
    subject: ticket.subject,
    message: body,
    reference: publicId,
  });

  void postVnocSupportCase(`ticket:${publicId}`);

  if (useAi) queueAiTurn(ticket.id);

  return { publicId, created: true, ticketId: ticket.id };
}
