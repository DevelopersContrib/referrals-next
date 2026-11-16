import type { MailProvider } from "./types";

/**
 * Active outbound provider. Set EMAIL_PROVIDER=ses|resend explicitly, or:
 * - defaults to `resend` when RESEND_API_KEY is set
 * - otherwise `ses`
 */
export function emailProvider(): MailProvider {
  const explicit = process.env.EMAIL_PROVIDER?.toLowerCase();
  if (explicit === "resend" || explicit === "ses") return explicit;
  return process.env.RESEND_API_KEY ? "resend" : "ses";
}

/** Whether the active provider has credentials to send. */
export function emailConfigured(): boolean {
  if (emailProvider() === "resend") {
    return Boolean(process.env.RESEND_API_KEY?.trim());
  }
  return Boolean(
    process.env.AWS_ACCESS_KEY_ID?.trim() &&
      process.env.AWS_SECRET_ACCESS_KEY?.trim() &&
      (process.env.SES_REGION || process.env.AWS_SES_REGION || process.env.AWS_REGION)
  );
}

export function sesRegion(): string {
  return (
    process.env.SES_REGION ||
    process.env.AWS_SES_REGION ||
    process.env.AWS_REGION ||
    "us-east-1"
  );
}

export function defaultFromEmail(fallback = "noreply@example.com"): string {
  return (
    process.env.SES_FROM_EMAIL?.trim() ||
    process.env.SUPPORT_FROM_EMAIL?.trim() ||
    process.env.CONTACT_EMAIL?.trim() ||
    fallback
  );
}

function formatFrom(from: string, fromName?: string): string {
  return fromName ? `${fromName} <${from}>` : from;
}

function encodeSubject(subject: string): string {
  if (/^[\x20-\x7E]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`;
}

/**
 * Headers on every app email: it is machine-sent, so other systems must not
 * auto-reply to it (RFC 3834). Without these, a bounce or an out-of-office
 * answering a support notification can start a mail loop.
 */
export const AUTO_SUBMITTED_HEADERS: Readonly<Record<string, string>> = {
  "Auto-Submitted": "auto-generated",
  "X-Auto-Response-Suppress": "All",
};

/** Header values must stay on one line (no CR/LF header injection). */
function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function base64Lines(content: string): string {
  return (Buffer.from(content, "utf8").toString("base64").match(/.{1,76}/g) || []).join("\r\n");
}

/** Raw MIME message (SES SendRawEmail) with the auto-submitted headers always set. */
export function buildRawMime(args: {
  from: string;
  fromName?: string;
  to: string | string[];
  replyTo?: string;
  subject: string;
  text?: string;
  html: string;
  listUnsubscribeUrl?: string;
}): Uint8Array {
  const source = oneLine(formatFrom(args.from, args.fromName));
  const boundary = `_contrib_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const to = oneLine(Array.isArray(args.to) ? args.to.join(", ") : args.to);
  const lines: string[] = [`From: ${source}`, `To: ${to}`];
  if (args.replyTo) lines.push(`Reply-To: ${oneLine(args.replyTo)}`);
  if (args.listUnsubscribeUrl) {
    lines.push(`List-Unsubscribe: <${oneLine(args.listUnsubscribeUrl)}>`);
    lines.push("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  }
  for (const [name, value] of Object.entries(AUTO_SUBMITTED_HEADERS)) lines.push(`${name}: ${value}`);
  lines.push(`Subject: ${encodeSubject(args.subject)}`);
  lines.push("MIME-Version: 1.0");
  lines.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
  lines.push("");
  if (args.text) {
    lines.push(`--${boundary}`);
    lines.push("Content-Type: text/plain; charset=UTF-8");
    lines.push("Content-Transfer-Encoding: base64");
    lines.push("");
    lines.push(base64Lines(args.text));
    lines.push("");
  }
  lines.push(`--${boundary}`);
  lines.push("Content-Type: text/html; charset=UTF-8");
  lines.push("Content-Transfer-Encoding: base64");
  lines.push("");
  lines.push(base64Lines(args.html));
  lines.push("");
  lines.push(`--${boundary}--`);
  lines.push("");
  return Buffer.from(lines.join("\r\n"), "utf8");
}

export type SesSendOpts = {
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
};

export async function sendViaSes(
  args: import("./types").AppSendEmailArgs,
  opts: SesSendOpts = {}
): Promise<void> {
  const region = opts.region || sesRegion();
  const accessKeyId = opts.accessKeyId || process.env.AWS_ACCESS_KEY_ID || "";
  const secretAccessKey = opts.secretAccessKey || process.env.AWS_SECRET_ACCESS_KEY || "";
  if (!region || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "SES missing region or AWS credentials (SES_REGION / AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY)."
    );
  }

  const { SESClient, SendRawEmailCommand } = await import("@aws-sdk/client-ses");
  const ses = new SESClient({ region, credentials: { accessKeyId, secretAccessKey } });
  const html = args.html || args.text.replace(/\n/g, "<br>");

  // Always raw, so the auto-submitted headers go out on every message.
  await ses.send(
    new SendRawEmailCommand({
      Source: formatFrom(args.from, args.fromName),
      Destinations: [args.to],
      RawMessage: { Data: buildRawMime({ ...args, html }) },
    })
  );
}

export async function sendViaResend(
  args: import("./types").AppSendEmailArgs,
  opts: { apiKey?: string } = {}
): Promise<void> {
  const apiKey = opts.apiKey || process.env.RESEND_API_KEY || "";
  if (!apiKey) {
    throw new Error("Resend missing RESEND_API_KEY.");
  }

  const { Resend } = await import("resend");
  const resend = new Resend(apiKey);
  const from = formatFrom(args.from, args.fromName);
  const html = args.html || args.text.replace(/\n/g, "<br>");
  const headers: Record<string, string> = { ...AUTO_SUBMITTED_HEADERS };
  if (args.listUnsubscribeUrl) {
    headers["List-Unsubscribe"] = `<${args.listUnsubscribeUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }

  const { error } = await resend.emails.send({
    from,
    to: [args.to],
    subject: args.subject,
    html,
    text: args.text,
    ...(args.replyTo ? { replyTo: args.replyTo } : {}),
    headers,
  });
  if (error) throw new Error(`Resend send failed: ${error.message}`);
}
