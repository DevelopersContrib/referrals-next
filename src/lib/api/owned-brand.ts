import type { member_urls } from "@prisma/client";
import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiError, authenticateApiKey, parseId } from "@/lib/api/helpers";

export type BrandCtx = { params: Promise<{ brandId: string }> };

/** The API key's member and one of their own brands, or the error to return. */
export async function ownedBrandFromKey(
  req: NextRequest,
  ctx: BrandCtx,
): Promise<{ error: NextResponse } | { memberId: number; brand: member_urls }> {
  const memberId = await authenticateApiKey(req);
  if (!memberId) return { error: apiError("Invalid or missing API key", 401) };
  const id = parseId((await ctx.params).brandId);
  const brand =
    id === null
      ? null
      : await prisma.member_urls.findFirst({ where: { id, member_id: memberId } });
  if (!brand) return { error: apiError("Brand not found", 404) };
  return { memberId, brand };
}
