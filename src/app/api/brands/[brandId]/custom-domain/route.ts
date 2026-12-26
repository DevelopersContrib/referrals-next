import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  connectCustomDomain,
  disconnectCustomDomain,
  getCustomDomain,
} from "@/lib/custom-domain";

type Ctx = { params: Promise<{ brandId: string }> };

async function owner(
  ctx: Ctx,
): Promise<{ error: NextResponse } | { brandId: number; memberId: number }> {
  const session = await auth();
  if (!session?.user?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const memberId = parseInt(session.user.id, 10);
  const brandId = parseInt((await ctx.params).brandId, 10);
  const brand = await prisma.member_urls.findUnique({ where: { id: brandId }, select: { member_id: true } });
  if (!brand || brand.member_id !== memberId) {
    return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  }
  return { brandId, memberId };
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const c = await owner(ctx);
  if ("error" in c) return c.error;
  return NextResponse.json(await getCustomDomain(c.brandId));
}

/** Connect refer.theirsite.com (or any hostname they own) to this brand. */
export async function POST(req: NextRequest, ctx: Ctx) {
  const c = await owner(ctx);
  if ("error" in c) return c.error;
  const body = (await req.json().catch(() => ({}))) as { domain?: unknown } | null;
  const result = await connectCustomDomain({ ...c, domain: body?.domain });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, ...(result.code ? { code: result.code } : {}) },
      { status: result.httpStatus },
    );
  }
  return NextResponse.json({ domain: result.domain, status: result.status });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const c = await owner(ctx);
  if ("error" in c) return c.error;
  await disconnectCustomDomain(c.brandId);
  return NextResponse.json({ ok: true });
}
