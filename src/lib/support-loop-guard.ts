/**
 * Mail-loop guard for the support inbox.
 *
 * support@referrals.com is routed (Cloudflare Email Routing → workers/support-inbound
 * → /api/webhooks/support-inbound). Anything the app sends that lands back in that
 * inbox, and any robot that answers our mail, can loop forever. These checks are
 * pure (no DB) so they can be unit-tested and reused by the inbound ingest and by
 * every outbound support email.
 */
import { rfDefaultFromEmail } from "@/lib/mail-send";
import { NETWORK_SITES } from "@/lib/network-sites";

/** Robot mailboxes: bounces, no-reply senders, notification bots, auto-replies. */
const ROBOT_LOCAL_RE =
  /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|bounces?|notifications?|auto-?reply)([-+._].*)?$/i;

/** Mail filters and bounce relays that only ever send automatic notices. */
const ROBOT_DOMAINS = ["ppops.net", "amazonses.com"];

const AUTO_SUBJECT_RE =
  /^\s*(undeliverable|delivery status notification|mail delivery failed|returned mail|auto(matic)?[- ]?re(ply|sponse)|out of office|ooo\b|thanks for contacting|we (have )?received your)/i;

/** Customer-service auto-ack bodies that lack proper Auto-Submitted headers. */
const AUTO_BODY_RE =
  /thanks for contacting[\s\S]{0,120}(customer service|support)|one of our (customer service|support) team will get back|this is an automated (reply|response|message)|we (have )?received your (email|message|request|enquiry|inquiry)/i;

function domainOf(email: string): string {
  const at = email.lastIndexOf("@");
  return at === -1 ? "" : email.slice(at + 1).trim().toLowerCase();
}

function localOf(email: string): string {
  const at = email.lastIndexOf("@");
  return (at === -1 ? email : email.slice(0, at)).trim().toLowerCase();
}

function matchesDomain(domain: string, list: Iterable<string>): boolean {
  for (const d of list) {
    if (domain === d || domain.endsWith(`.${d}`)) return true;
  }
  return false;
}

/** Domains we send from: referrals.com, the network clones, the support sender, and SUPPORT_OWN_DOMAINS. */
export function ownDomains(): Set<string> {
  const set = new Set<string>(["referrals.com"]);
  for (const site of NETWORK_SITES) set.add(site.domain.toLowerCase());
  const fromDomain = domainOf(rfDefaultFromEmail());
  if (fromDomain) set.add(fromDomain);
  for (const d of (process.env.SUPPORT_OWN_DOMAINS || "").split(",")) {
    const v = d.trim().toLowerCase();
    if (v) set.add(v);
  }
  return set;
}

/** Why this address must never open/extend a ticket or receive a ticket email, or null if it's a person. */
export function robotOrOwnAddressReason(email: string | null | undefined): string | null {
  const addr = (email || "").trim().toLowerCase();
  if (!addr || !addr.includes("@")) return "invalid_address";
  const local = localOf(addr);
  const domain = domainOf(addr);
  if (ROBOT_LOCAL_RE.test(local)) return `robot_sender:${local}`;
  if (matchesDomain(domain, ROBOT_DOMAINS)) return `filter_sender:${domain}`;
  if (matchesDomain(domain, ownDomains())) return `own_address:${domain}`;
  return null;
}

export type InboundHeaders = Record<string, string | undefined>;

function header(headers: InboundHeaders | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  const want = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === want && v != null) return String(v);
  }
  return undefined;
}

/** Why the message is an automatic one (bounce, auto-reply, list mail), or null. */
export function automaticMessageReason(input: {
  subject?: string;
  headers?: InboundHeaders;
  /** Envelope sender (MAIL FROM). Only checked when the worker sent it; "" or <> is a bounce. */
  envelopeFrom?: string;
  /** Plain-text body snippet — catches CS auto-acks that omit Auto-Submitted. */
  body?: string;
}): string | null {
  const h = input.headers;

  const autoSubmitted = header(h, "auto-submitted");
  if (autoSubmitted !== undefined && autoSubmitted.trim().toLowerCase() !== "no") {
    return `auto_submitted:${autoSubmitted.trim().toLowerCase()}`;
  }

  const precedence = header(h, "precedence");
  if (precedence && /^(bulk|junk|list|auto_reply)$/i.test(precedence.trim())) {
    return `precedence:${precedence.trim().toLowerCase()}`;
  }

  for (const name of ["x-autoreply", "x-autorespond", "x-auto-response-suppress", "list-id", "list-unsubscribe"]) {
    if (header(h, name) !== undefined) return `header:${name}`;
  }

  const returnPath = header(h, "return-path");
  if (returnPath !== undefined && /^\s*<?\s*>?\s*$/.test(returnPath)) return "bounce:empty_return_path";
  if (input.envelopeFrom !== undefined && /^\s*<?\s*>?\s*$/.test(input.envelopeFrom)) {
    return "bounce:empty_envelope_from";
  }

  if (input.subject && AUTO_SUBJECT_RE.test(input.subject)) return "auto_subject";
  if (input.body && AUTO_BODY_RE.test(input.body.slice(0, 1200))) return "auto_body";
  return null;
}

/** One answer for the inbound webhook: drop this email (reason) or ingest it (null). */
export function inboundIgnoreReason(input: {
  fromEmail: string;
  subject?: string;
  headers?: InboundHeaders;
  envelopeFrom?: string;
  body?: string;
}): string | null {
  return robotOrOwnAddressReason(input.fromEmail) ?? automaticMessageReason(input);
}

let warnedNoStaffInbox = false;

/**
 * Where staff notifications go: SUPPORT_STAFF_NOTIFY_EMAIL, a human inbox that is
 * NOT routed to the support worker (e.g. admin@referrals.com). Never the support
 * sender itself, never a robot; when unset or unusable, staff emails are skipped.
 * One of our own domains is allowed here because it's set on purpose, and our own
 * mail that does land in the support worker is dropped on ingest anyway.
 */
export function staffNotifyEmail(): string | null {
  const to = (process.env.SUPPORT_STAFF_NOTIFY_EMAIL || "").trim().toLowerCase();
  let reason: string | null = null;
  if (!to) reason = "unset";
  else if (to === rfDefaultFromEmail().trim().toLowerCase()) reason = "is the routed support inbox";
  else {
    const r = robotOrOwnAddressReason(to);
    if (r && !r.startsWith("own_address")) reason = r;
  }
  if (reason) {
    if (!warnedNoStaffInbox) {
      warnedNoStaffInbox = true;
      console.warn(
        `[support] staff notifications skipped: SUPPORT_STAFF_NOTIFY_EMAIL ${reason === "unset" ? "is not set" : `is not usable (${reason})`}`
      );
    }
    return null;
  }
  return to;
}
