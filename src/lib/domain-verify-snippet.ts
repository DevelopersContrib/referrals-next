const DEFAULT_ORIGIN = "https://referrals.com";

export function verificationOrigin(): string {
  const raw =
    (typeof process !== "undefined" && process.env.NEXT_PUBLIC_APP_URL) ||
    DEFAULT_ORIGIN;
  return String(raw).replace(/\/+$/, "") || DEFAULT_ORIGIN;
}

export function verificationScriptSrc(origin = verificationOrigin()): string {
  return `${origin}/v.js`;
}

export function verificationSnippet(token: string, origin = verificationOrigin()): string {
  return `<script src="${verificationScriptSrc(origin)}" data-referrals-verify="${token}" async></script>`;
}

export function verificationMetaTag(token: string): string {
  return `<meta name="referrals-site-verification" content="${token}">`;
}

export function htmlContainsVerifyToken(html: string, token: string): boolean {
  if (!token || token.length < 16) return false;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const script = new RegExp(`data-referrals-verify=["']${escaped}["']`, "i");
  const metaNameFirst = new RegExp(
    `name=["']referrals-site-verification["'][^>]*content=["']${escaped}["']`,
    "i",
  );
  const metaContentFirst = new RegExp(
    `content=["']${escaped}["'][^>]*name=["']referrals-site-verification["']`,
    "i",
  );
  return script.test(html) || metaNameFirst.test(html) || metaContentFirst.test(html);
}
