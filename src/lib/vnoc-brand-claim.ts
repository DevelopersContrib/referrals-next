import { NextResponse } from "next/server";
import { corsHeaders } from "@/lib/api/helpers";
import { isVnocNetworkDomain } from "@/lib/go-referral";
import { normalizeDomain } from "@/lib/domain-brand";
import { prisma } from "@/lib/prisma";
import { memberIdIsPlatformAdmin } from "@/lib/platform-admin";

/** Network / VNOC portfolio domains may only be added by a platform admin. */
export const VNOC_BRAND_RESERVED_CODE = "VNOC_BRAND_RESERVED";
export const VNOC_BRAND_RESERVED_MESSAGE =
  "That website is a Referrals.com network brand. Only the platform team can add it. Use your own domain.";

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

export type VnocRegistryLookup = (domain: string) => Promise<{ matched: boolean }>;

/** Bare + www variants so handyman.com and www.handyman.com collide. */
export function domainClaimKeys(input: string): string[] {
  const bare = normalizeDomain(input);
  if (!bare) return [];
  return [bare, `www.${bare}`];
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
      OR: [{ in_vnoc: true }, { vnoc_id: { not: null } }],
      ...(excludeBrandId ? { NOT: { id: excludeBrandId } } : {}),
    },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  return Boolean(row);
}

async function defaultRegistryLookup(domain: string): Promise<{ matched: boolean }> {
  try {
    return { matched: await isVnocNetworkDomain(domain) };
  } catch {
    return { matched: false };
  }
}

/**
 * Can this caller create or retarget a brand at `domain`?
 * Platform admins always may. Everyone else is blocked when the host is in
 * the VNOC portfolio or already stored as a network brand.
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
  if (registry.matched) {
    return {
      ok: false,
      code: VNOC_BRAND_RESERVED_CODE,
      message: VNOC_BRAND_RESERVED_MESSAGE,
    };
  }

  return { ok: true };
}

export async function resolveCallerIsAdmin(opts: {
  memberId: number;
  isAdminFromSession?: boolean;
}): Promise<boolean> {
  if (opts.isAdminFromSession) return true;
  return memberIdIsPlatformAdmin(opts.memberId);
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
