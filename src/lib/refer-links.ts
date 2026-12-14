/**
 * Referrals.com refer link builder.
 *
 * Outbound platform links for network brands MUST use
 *   https://www.referrals.com/go?ref=<domain>&url=<destination>
 * so click attribution flows through goReferralRedirect → domain-referrer →
 * campaign-participant machinery.
 *
 * NEVER use go.vnoc.com/r affiliate tracker as a referrals.com refer link.
 * NEVER use bare destination URLs for outbound network brand links.
 */

import { normalizeDomain } from "@/lib/domain-brand";

export { normalizeDomain };

function appOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    "https://www.referrals.com"
  ).replace(/\/+$/, "");
}

/**
 * Build a refer link: `{origin}/go?ref={referrerDomain}&url={destinationUrl}`
 *
 * When a visitor clicks this, goReferralRedirect credits the referrer domain
 * in the destination's campaign (or the platform signup campaign) and 302s
 * the visitor to the destination with an rref cookie.
 */
export function buildReferLink(
  referrerDomain: string,
  destinationUrl?: string | null,
): string {
  const origin = appOrigin();
  const ref = normalizeDomain(referrerDomain);
  if (!ref) throw new Error("referrerDomain is required");

  const base = `${origin}/go?ref=${encodeURIComponent(ref)}`;
  if (!destinationUrl?.trim()) return base;
  return `${base}&url=${encodeURIComponent(destinationUrl.trim())}`;
}

/**
 * Build a refer link to the referrals.com signup page, credited to `domain`.
 * Equivalent to what network-sites.ts networkSignupHref produces.
 */
export function buildSignupReferLink(domain: string): string {
  const origin = appOrigin();
  const dest = `${origin}/signup?via=${encodeURIComponent(normalizeDomain(domain))}`;
  return buildReferLink(domain, dest);
}

/**
 * Build a short /go/<domain> refer link (referrer only, no destination).
 * Visitor lands on /signup and the domain is credited as the referrer.
 */
export function buildGoReferLink(domain: string): string {
  const origin = appOrigin();
  return `${origin}/go/${encodeURIComponent(normalizeDomain(domain))}`;
}

/**
 * Returns true when a URL is a valid referrals.com refer link
 * (uses /go or /go/<domain>, not go.vnoc.com/r or a bare destination).
 */
export function isReferLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    if (host !== "referrals.com" && host !== "localhost" && host !== "127.0.0.1") {
      return false;
    }
    return parsed.pathname === "/go" || parsed.pathname.startsWith("/go/");
  } catch {
    return false;
  }
}

/**
 * Returns true when a URL uses the go.vnoc.com/r affiliate tracker
 * (which must NOT be used as a referrals.com refer link).
 */
export function isVnocAffiliateTracker(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname === "go.vnoc.com" && parsed.pathname.startsWith("/r");
  } catch {
    return false;
  }
}

/**
 * Build the outbound href for a brand's website on public and dashboard pages.
 *
 * VNOC / network brands (in_vnoc or vnoc_id set) route through the refer link
 * so clicks are attributed. Non-network brands keep the bare URL because the
 * owner registered the brand themselves — refer attribution is irrelevant.
 *
 * Always returns a string (falling back to "" when neither url nor domain is
 * present) so callers never need to add divergent ?? fallbacks.
 */
export function outboundBrandHref(brand: {
  url?: string | null;
  domain?: string | null;
  in_vnoc?: boolean | null;
  vnoc_id?: number | null;
}): string {
  const raw = (brand.url || brand.domain || "").trim();
  if (!raw) return "";

  const dest = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const isNetwork = Boolean(brand.in_vnoc) || brand.vnoc_id != null;
  if (!isNetwork) return dest;

  const domain = normalizeDomain(raw);
  if (!domain) return dest;
  return buildReferLink(domain, dest);
}
