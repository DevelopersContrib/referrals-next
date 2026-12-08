import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  canMemberAddBrand,
  subscriptionRequiredResponse,
} from "@/lib/member-subscription";
import { claimBrandSlug, extractDomainFromUrl } from "@/lib/brand-access";
import { guardBrandSlug } from "@/lib/brand-slug-guard";
import { vnocBrandClaimGuard } from "@/lib/vnoc-brand-claim";
import { sessionIsPlatformAdmin } from "@/lib/require-platform-admin";
import { newBrandVerifyFields } from "@/lib/domain-verify";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const memberId = parseInt(session.user.id, 10);

    const brands = await prisma.member_urls.findMany({
      where: { member_id: memberId },
      orderBy: { date_added: "desc" },
    });

    return NextResponse.json(brands);
  } catch (error) {
    console.error("Error fetching brands:", error);
    return NextResponse.json(
      { error: "Failed to fetch brands" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const memberId = parseInt(session.user.id, 10);
    const body = await req.json();

    const { url, description, slug } = body;

    if (!url) {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }

    const canAdd = await canMemberAddBrand(memberId);
    if (!canAdd.ok) {
      return subscriptionRequiredResponse(
        "You can set up 1 unpaid brand. Publish it, or use an agency plan, to add another.",
      );
    }

    const slugGuard = await guardBrandSlug({ slug, website: url });
    if (!slugGuard.ok) return slugGuard.response;

    const domain = extractDomainFromUrl(url);
    const isAdmin = await sessionIsPlatformAdmin(
      session.user as { id?: string; isAdmin?: boolean },
    );
    const reserved = await vnocBrandClaimGuard({
      domain,
      memberId,
      isAdminFromSession: isAdmin,
    });
    if (reserved) return reserved;

    const created = await prisma.member_urls.create({
      data: {
        url,
        description: description || null,
        member_id: memberId,
        domain,
        ...newBrandVerifyFields(isAdmin),
      },
    });
    const claimed = await claimBrandSlug(created.id, slugGuard.slug, domain);

    return NextResponse.json({ ...created, slug: claimed }, { status: 201 });
  } catch (error) {
    console.error("Error creating brand:", error);
    return NextResponse.json(
      { error: "Failed to create brand" },
      { status: 500 },
    );
  }
}
