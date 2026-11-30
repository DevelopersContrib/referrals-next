/**
 * Heuristic spam classifier for the support inbox.
 * Contact-form pitches and inbound phishing/SEO mail get status=spam so staff
 * can bulk-delete them. Logged-in member tickets are never auto-marked.
 */

export type SupportSpamInput = {
  email?: string | null;
  name?: string | null;
  subject?: string | null;
  body?: string | null;
  source?: string | null;
};

const PHISH_RE =
  /webmail|imap\/?pop3|keep existing password|authentication (canceled|cancelled|expired)|account (has been )?(locked|suspended|placed on hold|limited)|failed kyc|verify a recent purchase|your bank account will be charged|dhl express|waybill|encrypted message|docusign|restore your pending undelivered|delivery delay notice|mail server blocked|spf softfail|complete your delivery|password (will expire|reminder)|update your password|incoming mails blocked|special loan|purchase order|donation funds|bequest from|quickbooks|digital statement|benefits account|security alert|action needed now|profile updated|verify your/i;

const PITCH_RE =
  /shipping containers|iso tank|freelance writer|guest post|wikipedia|saas scored|claim your listing|ai receptionist|complimentary (cleaning|bid)|grade a shipping|truck crane|bulldozer|rfq\b|supply of |chat\s*gpt.{0,40}(listing|おすすめ|近く)|free claude credits|renewal notification|let'?s talk about your issues|property rate|genius article|locaux propres|cleaning bid/i;

const DEAR_SIR_RE = /dear\s+sir(\s*\/\s*madam)?/i;

const ROBOTISH_LOCAL_RE =
  /^(donotreply|do-?not-?reply|noreply|no-reply|mailer-daemon|postmaster|notify|smtp|webmaster|administrator|webmail|online_services)/i;

function textOf(input: SupportSpamInput): string {
  return [input.subject, input.body, input.name, input.email].filter(Boolean).join("\n");
}

function localPart(email: string): string {
  const at = email.indexOf("@");
  return (at === -1 ? email : email.slice(0, at)).toLowerCase();
}

function cjkRatio(s: string): number {
  if (!s) return 0;
  const cjk = s.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0;
  return cjk / Math.max(s.length, 1);
}

function htmlEntityHeavy(s: string): boolean {
  return (s.match(/&#\d{2,5};/g)?.length ?? 0) >= 6;
}

function looksLikeRealProductSupport(text: string): boolean {
  return /\b(paypal|checkout|widget embed|referral campaign|plan expiry|my campaign|our campaign|go live|publish (my|the) brand)\b/i.test(
    text,
  );
}

/** Why this ticket is spam, or null if it should stay in the queue. */
export function supportSpamReason(input: SupportSpamInput): string | null {
  if (input.source === "member_dashboard") return null;

  const email = (input.email || "").trim().toLowerCase();
  const subject = (input.subject || "").trim();
  const body = (input.body || "").trim();
  const text = textOf(input);

  if (looksLikeRealProductSupport(text)) return null;

  if (email.endsWith("@referrals.com") || email.endsWith("@referrals.net")) {
    return "spoofed_own";
  }
  if (email && ROBOTISH_LOCAL_RE.test(localPart(email))) return "robot_local";
  if (PHISH_RE.test(text)) return "phishing";
  if (PITCH_RE.test(text)) return "cold_pitch";
  if (htmlEntityHeavy(body) || htmlEntityHeavy(subject)) return "obfuscated";
  if (cjkRatio(subject + body) > 0.25 && /support@referrals\.com/i.test(text)) {
    return "cjk_mailbox_phish";
  }
  if (DEAR_SIR_RE.test(text) && /\brfq\b|quotation|best (technical|commercial) offer/i.test(text)) {
    return "rfq_blast";
  }

  const links = text.match(/https?:\/\//gi)?.length ?? 0;
  if (links >= 4 && body.length < 800 && !input.source?.includes("member")) {
    return "link_blast";
  }

  const compact = body.replace(/\s+/g, " ");
  if (compact.length < 80 && /https?:\/\//i.test(body) && /\btest\b/i.test(body)) {
    return "test_spam";
  }

  return null;
}
