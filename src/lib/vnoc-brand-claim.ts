import { NextResponse } from "next/server";
import { corsHeaders } from "@/lib/api/helpers";
import { normalizeDomain } from "@/lib/domain-brand";
import { prisma } from "@/lib/prisma";
import { vnocPrisma } from "@/lib/vnoc-db";

/** Network / VNOC portfolio domains may only be added by an admin or team member. */
export const VNOC_BRAND_RESERVED_CODE = "VNOC_BRAND_RESERVED";
export const VNOC_BRAND_RESERVED_MESSAGE =
  "This domain is included in the VNOC network and needs admin privileges.";

export class VnocBrandReservedError extends Error {
  readonly code = VNOC_BRAND_RESERVED_CODE;
  constructor(message = VNOC_BRAND_RESERVED_MESSAGE) {
    super(message);
    this.name = "VnocBrandReservedError";
  }
}

export type VnocBrandClaimResult =
  | { ok: true }
  | { ok: false; code: typeof VNOC_BRAND_RESERVED_CODE; message: string };

export type VnocRegistryLookup = (domain: string) => Promise<{
  matched: boolean;
  unreachable?: boolean;
}>;

/** Bare + www variants so handyman.com and www.handyman.com collide. */
export function domainClaimKeys(input: string): string[] {
  const bare = normalizeDomain(input);
  if (!bare) return [];
  return [bare, `www.${bare}`];
}

/** Platform hosts: never claimable by an external member. */
export function isPlatformNetworkHost(domain: string): boolean {
  const bare = normalizeDomain(domain);
  if (!bare) return false;
  const host = bare.replace(/^www\./, "");
  return host === "referrals.com" || host.endsWith(".referrals.com");
}

async function defaultLocalVnocExists(
  domain: string,
  excludeBrandId?: number,
): Promise<boolean> {
  const keys = domainClaimKeys(domain);
  if (keys.length === 0) return false;
  const row = await prisma.member_urls.findFirst({
    where: {
      domain: { in: keys },
      OR: [{ in_vnoc: true }, { vnoc_id: { gt: 0 } }],
      ...(excludeBrandId ? { NOT: { id: excludeBrandId } } : {}),
    },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  return Boolean(row);
}

async function defaultRegistryLookup(
  domain: string,
): Promise<{ matched: boolean; unreachable?: boolean }> {
  if (!vnocPrisma) return { matched: false, unreachable: true };
  const clean = normalizeDomain(domain);
  if (!clean) return { matched: false };
  try {
    const rows = await vnocPrisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT 1 AS n FROM Domains WHERE DomainName = ? OR DomainName = ? LIMIT 1`,
      clean,
      `www.${clean}`,
    );
    return { matched: rows.length > 0 };
  } catch (err) {
    console.error("[vnoc-brand-claim] VNOC registry lookup failed:", err);
    return { matched: false, unreachable: true };
  }
}

/**
 * Can this caller create or retarget a brand at `domain`?
 * Platform admins and VNOC team members (`isAdmin`) always may. Everyone else
 * is blocked for referrals.com, VNOC portfolio hosts, local network brands,
 * or when the registry cannot be reached.
 */
export async function memberMayClaimBrandDomain(
  opts: {
    domain: string;
    isAdmin: boolean;
    excludeBrandId?: number;
  },
  deps?: {
    registryLookup?: VnocRegistryLookup;
    localVnocExists?: (domain: string, excludeBrandId?: number) => Promise<boolean>;
  },
): Promise<VnocBrandClaimResult> {
  if (opts.isAdmin) return { ok: true };

  const domain = normalizeDomain(opts.domain);
  if (!domain) return { ok: true };

  if (isPlatformNetworkHost(domain)) {
    return {
      ok: false,
      code: VNOC_BRAND_RESERVED_CODE,
      message: VNOC_BRAND_RESERVED_MESSAGE,
    };
  }

  const localExists = deps?.localVnocExists ?? defaultLocalVnocExists;
  if (await localExists(domain, opts.excludeBrandId)) {
    return {
      ok: false,
      code: VNOC_BRAND_RESERVED_CODE,
      message: VNOC_BRAND_RESERVED_MESSAGE,
    };
  }

  const registryLookup = deps?.registryLookup ?? defaultRegistryLookup;
  const registry = await registryLookup(domain);
  // Fail closed: if we cannot ask the registry, do not let a member claim it.
  if (registry.matched || registry.unreachable) {
    return {
      ok: false,
      code: VNOC_BRAND_RESERVED_CODE,
      message: VNOC_BRAND_RESERVED_MESSAGE,
    };
  }

  return { ok: true };
}

/** Platform admin (`is_admin`) or VNOC team (`is_team`) may claim network domains. */
export async function memberIdMayClaimVnocBrand(memberId: number): Promise<boolean> {
  if (!Number.isFinite(memberId)) return false;
  const row = await prisma.members.findUnique({
    where: { id: memberId },
    select: { is_admin: true, is_team: true },
  });
  return row?.is_admin === true || row?.is_team === true;
}

export async function resolveCallerIsAdmin(opts: {
  memberId: number;
  isAdminFromSession?: boolean;
}): Promise<boolean> {
  if (opts.isAdminFromSession) return true;
  return memberIdMayClaimVnocBrand(opts.memberId);
}

/** 403 JSON for dashboard routes and REST v1. */
export function vnocBrandReservedResponse(kind: "dashboard" | "v1" = "dashboard") {
  const body =
    kind === "v1"
      ? {
          success: false as const,
          error: VNOC_BRAND_RESERVED_MESSAGE,
          code: VNOC_BRAND_RESERVED_CODE,
        }
      : {
          error: VNOC_BRAND_RESERVED_MESSAGE,
          code: VNOC_BRAND_RESERVED_CODE,
        };
  return NextResponse.json(body, {
    status: 403,
    headers: kind === "v1" ? corsHeaders() : undefined,
  });
}

/**
 * Return a 403 response when a non-admin tries to claim a network domain,
 * otherwise null so the caller can proceed.
 */
export async function vnocBrandClaimGuard(opts: {
  domain: string;
  memberId: number;
  isAdminFromSession?: boolean;
  excludeBrandId?: number;
  api?: boolean;
}): Promise<NextResponse | null> {
  const isAdmin = await resolveCallerIsAdmin({
    memberId: opts.memberId,
    isAdminFromSession: opts.isAdminFromSession,
  });
  const claim = await memberMayClaimBrandDomain({
    domain: opts.domain,
    isAdmin,
    excludeBrandId: opts.excludeBrandId,
  });
  if (claim.ok) return null;
  return vnocBrandReservedResponse(opts.api ? "v1" : "dashboard");
}

/** Throw if a non-admin member tries to create a network brand (analysis path). */
export async function assertMemberMayClaimBrandDomain(opts: {
  domain: string;
  memberId: number;
  isAdminFromSession?: boolean;
  excludeBrandId?: number;
}): Promise<void> {
  const denied = await vnocBrandClaimGuard(opts);
  if (denied) throw new VnocBrandReservedError();
}
