const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

/** Trimmed, lower-case address, or null when it isn't one we could mail. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.toLowerCase().trim();
  return email.length <= 100 && EMAIL_RE.test(email) ? email : null;
}
