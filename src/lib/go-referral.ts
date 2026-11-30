import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeDomain } from "@/lib/domain-brand";
import { getOrCreateDomainReferrer, resolveTargetCampaign } from "@/lib/domain-referrer";
import { referralsSignupCampaignId } from "@/lib/signup-referral";
import { lookupVnocDomain } from "@/lib/analysis/vnoc";

/**
 * Credit a referring domain and 302 to a safe destination.
 * Used by GET /go/<domain> and the legacy GET /go?url=&ref=.
 *
 * - Destination on referrals.com (or none): unchanged — credit the referrer in its
 *   own campaign (or the platform signup campaign) and land on /signup.
 * - Destination is a VNOC network domain (e.g. handyman.com): forward the visitor
 *   THERE, credited as a domain referrer inside the destination's own campaign, with
 *   `?rref=<participant id>` so the destination's bridge can report the conversion.
 * - Anything else: /signup (never an open redirect).
 */
export async function goReferralRedirect(
  referrerInput: string,
  destinationInput?: string | null
) {
  const root = (process.env.NEXT_PUBLIC_APP_URL || "https://www.referrals.com").replace(
    /\/$/,
    ""
  );
  const referrer = normalizeDomain(safeDecode(referrerInput || ""));
  const { url: dest, networkDomain } = await resolveGoDestination(destinationInput, root);

  if (networkDomain) {
    return forwardToNetworkSite(dest, networkDomain, referrer);
  }

  let participantId: number | null = null;
  if (referrer) {
    try {
      const brand = await prisma.member_urls.findFirst({
        where: {
          OR: [{ domain: referrer }, { domain: `www.${referrer}` }],
        },
        select: { referral_campaign_id: true },
        orderBy: { date_added: "desc" },
      });
      const campaignId = brand?.referral_campaign_id || referralsSignupCampaignId();
      const link = await getOrCreateDomainReferrer(referrer, campaignId);
      participantId = link.participantId;
    } catch {
      /* still send them onward, just unattributed */
    }
  }

  if (participantId) {
    dest.searchParams.set("rref", String(participantId));
    dest.searchParams.set("utm_source", "referral");
    dest.searchParams.set("utm_medium", "domain");
    dest.searchParams.set("utm_campaign", referrer);
  }

  const res = NextResponse.redirect(dest.toString(), 302);
  if (participantId) {
    res.cookies.set("rref", String(participantId), {
      maxAge: 60 * 60 * 24 * 30,
      httpOnly: false,
      sameSite: "lax",
      path: "/",
    });
  }
  return res;
}

/**
 * Send the visitor to a network site. The referrer becomes a domain referrer in the
 * DESTINATION's campaign (the same rows /api/domain-refer creates), so the rref the
 * destination receives belongs to its own campaign. A destination with no public
 * campaign still gets the visitor, just unattributed (utm tags only).
 */
async function forwardToNetworkSite(dest: URL, networkDomain: string, referrer: string) {
  let participantId: number | null = null;
  if (referrer && referrer !== networkDomain) {
    try {
      const target = await resolveTargetCampaign(networkDomain);
      if (target) {
        const link = await getOrCreateDomainReferrer(referrer, target.campaign.id);
        participantId = link.participantId;
      }
    } catch {
      /* forward anyway, unattributed */
    }
  }
  if (participantId) dest.searchParams.set("rref", String(participantId));
  if (referrer) {
    dest.searchParams.set("utm_source", "referral");
    dest.searchParams.set("utm_medium", "domain");
    dest.searchParams.set("utm_campaign", referrer);
  }
  return NextResponse.redirect(dest.toString(), 302);
}

/** Hosts that are always fine to land on: referrals.com itself and local dev. */
function isReferralsHost(host: string): boolean {
  return (
    host === "referrals.com" ||
    host.endsWith(".referrals.com") ||
    host === "localhost" ||
    host === "127.0.0.1"
  );
}

/** Extra hosts allowed as network destinations, e.g. staging: GO_EXTRA_NETWORK_HOSTS=wwwhandyman.com */
function extraNetworkHosts(): Set<string> {
  return new Set(
    (process.env.GO_EXTRA_NETWORK_HOSTS || "")
      .split(",")
      .map((h) => normalizeDomain(h))
      .filter(Boolean)
  );
}

/** Only hop to referrals.com (and local) — never an open redirect. */
export function safeGoDestination(raw: string | null | undefined, fallbackOrigin: string): URL {
  const fallback = new URL(`${fallbackOrigin.replace(/\/$/, "")}/signup`);
  const parsed = parseHttpUrl(raw);
  if (!parsed) return fallback;
  return isReferralsHost(parsed.hostname.toLowerCase().replace(/^www\./, "")) ? parsed : fallback;
}

export type NetworkHostCheck = (domain: string) => Promise<boolean>;

const networkCache = new Map<string, { ok: boolean; at: number }>();
const NETWORK_CACHE_MS = 60 * 60 * 1000;
const NETWORK_CACHE_MAX = 5000;

/** Is this domain in the VNOC portfolio registry? Cached 1h per instance; false on any error. */
export const isVnocNetworkDomain: NetworkHostCheck = async (domain) => {
  const hit = networkCache.get(domain);
  if (hit && Date.now() - hit.at < NETWORK_CACHE_MS) return hit.ok;
  let ok = false;
  try {
    ok = (await lookupVnocDomain(domain)).matched;
  } catch {
    ok = false;
  }
  if (networkCache.size >= NETWORK_CACHE_MAX) networkCache.clear();
  networkCache.set(domain, { ok, at: Date.now() });
  return ok;
};

/**
 * Where should /go send the visitor? referrals.com URLs pass as before; a URL on a
 * VNOC network domain (or an extra host from env) passes and is flagged as a network
 * hop; everything else falls back to /signup.
 */
export async function resolveGoDestination(
  raw: string | null | undefined,
  fallbackOrigin: string,
  isNetworkDomain: NetworkHostCheck = isVnocNetworkDomain
): Promise<{ url: URL; networkDomain: string | null }> {
  const fallback = new URL(`${fallbackOrigin.replace(/\/$/, "")}/signup`);
  const parsed = parseHttpUrl(raw);
  if (!parsed) return { url: fallback, networkDomain: null };
  if (parsed.username || parsed.password) return { url: fallback, networkDomain: null };

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (isReferralsHost(host)) return { url: parsed, networkDomain: null };
  if (parsed.port && parsed.port !== "443" && parsed.port !== "80") {
    return { url: fallback, networkDomain: null };
  }
  if (extraNetworkHosts().has(host) || (await isNetworkDomain(host))) {
    return { url: parsed, networkDomain: host };
  }
  return { url: fallback, networkDomain: null };
}

function parseHttpUrl(raw: string | null | undefined): URL | null {
  if (!raw?.trim()) return null;
  try {
    const url = new URL(raw.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
