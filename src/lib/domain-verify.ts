import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { corsHeaders } from "@/lib/api/helpers";
import { extractDomainFromUrl } from "@/lib/brand-access";
import { normalizeDomain } from "@/lib/domain-brand";
import { isVnocBrand } from "@/lib/member-subscription";
import { prisma } from "@/lib/prisma";

export {
  htmlContainsVerifyToken,
  verificationMetaTag,
  verificationSnippet,
  verificationScriptSrc,
} from "@/lib/domain-verify-snippet";

export const DOMAIN_UNVERIFIED_CODE = "DOMAIN_UNVERIFIED";
export const DOMAIN_UNVERIFIED_MESSAGE =
  "Add the Referrals.com snippet to your site header, then click Verify.";

const UA =
  "Mozilla/5.0 (compatible; ReferralsBrandBot/1.0; +https://referrals.com/bot)";
const FETCH_TIMEOUT_MS = 9_000;

export function newDomainVerifyToken(): string {
  return randomBytes(16).toString("hex");
}

/** Fields for a new member_urls row. Admins / VNOC are pre-verified. */
export function newBrandVerifyFields(verified: boolean): {
  domain_verify_token: string;
  domain_verified_at: Date | null;
} {
  return {
    domain_verify_token: newDomainVerifyToken(),
    domain_verified_at: verified ? new Date() : null,
  };
}

export function isBrandDomainVerified(brand: {
  domain_verified_at?: Date | string | null;
  in_vnoc?: boolean | null;
  vnoc_id?: number | null;
}): boolean {
  if (isVnocBrand(brand)) return true;
  return brand.domain_verified_at != null;
}

export function domainUnverifiedResponse(kind: "dashboard" | "v1" = "dashboard") {
  const body =
    kind === "v1"
      ? {
          success: false as const,
          error: DOMAIN_UNVERIFIED_MESSAGE,
          code: DOMAIN_UNVERIFIED_CODE,
        }
      : {
          error: DOMAIN_UNVERIFIED_MESSAGE,
          code: DOMAIN_UNVERIFIED_CODE,
        };
  return NextResponse.json(body, {
    status: 403,
    headers: kind === "v1" ? corsHeaders() : undefined,
  });
}

function hostsMatch(a: string, b: string): boolean {
  return normalizeDomain(a) === normalizeDomain(b);
}

export async function fetchBrandHomepage(url: string): Promise<{
  ok: boolean;
  html: string;
  finalUrl: string;
  hostMismatch: boolean;
}> {
  const expectedHost = extractDomainFromUrl(url);
  const candidate = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(candidate, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
    });
    const html = (await res.text()).slice(0, 600_000);
    let finalHost = expectedHost;
    try {
      finalHost = new URL(res.url || candidate).hostname;
    } catch {
      finalHost = expectedHost;
    }
    const hostMismatch = !hostsMatch(finalHost, expectedHost);
    return {
      ok: res.ok && !hostMismatch,
      html,
      finalUrl: res.url || candidate,
      hostMismatch,
    };
  } catch {
    return { ok: false, html: "", finalUrl: candidate, hostMismatch: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function markBrandDomainVerified(brandId: number) {
  await prisma.member_urls.update({
    where: { id: brandId },
    data: { domain_verified_at: new Date() },
  });
}

export async function denyIfBrandDomainUnverified(
  brandId: number,
  kind: "dashboard" | "v1" = "dashboard",
): Promise<NextResponse | null> {
  const brand = await prisma.member_urls.findUnique({
    where: { id: brandId },
    select: { domain_verified_at: true, in_vnoc: true, vnoc_id: true },
  });
  if (!brand || isBrandDomainVerified(brand)) return null;
  return domainUnverifiedResponse(kind);
}

export async function ensureBrandVerifyToken(brandId: number): Promise<string> {
  const row = await prisma.member_urls.findUnique({
    where: { id: brandId },
    select: { domain_verify_token: true },
  });
  if (row?.domain_verify_token) return row.domain_verify_token;
  const token = newDomainVerifyToken();
  await prisma.member_urls.update({
    where: { id: brandId },
    data: { domain_verify_token: token },
  });
  return token;
}
