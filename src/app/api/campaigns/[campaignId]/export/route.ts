import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ campaignId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { campaignId } = await params;
  const memberId = parseInt(session.user.id, 10);
  const id = parseInt(campaignId, 10);

  const campaign = await prisma.member_campaigns.findFirst({
    where: { id, member_id: memberId },
  });
  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  try {
    const participants = await prisma.campaign_participants.findMany({
      where: { campaign_id: id },
      orderBy: { date_signedup: "desc" },
    });

    // Get share data
    const participantIds = participants.map((p) => p.id);
    const shares = await prisma.participants_share.groupBy({
      by: ["participant_id"],
      where: {
        campaign_id: id,
        participant_id: { in: participantIds },
      },
      _count: { id: true },
      _sum: { clicks: true },
    });

    const shareMap = new Map(
      shares.map((s) => [
        s.participant_id,
        { shares: s._count.id, clicks: s._sum.clicks || 0 },
      ])
    );

    // Get referral counts
    const referralCounts = await prisma.campaign_participants.groupBy({
      by: ["invited_by"],
      where: {
        campaign_id: id,
        invited_by: { in: participantIds },
      },
      _count: { id: true },
    });
    const referralMap = new Map(
      referralCounts.map((r) => [r.invited_by, r._count.id])
    );

    // Rewards each person has earned
    const rewards = await prisma.participants_rewards.findMany({
      where: { campaign_id: id },
      orderBy: { id: "asc" },
    });
    const rewardMap = new Map<number, string[]>();
    for (const r of rewards) {
      const what =
        r.coupon ||
        (r.reward_type === 5 && r.cash_value != null ? `Cash ${r.cash_value}` : "") ||
        (r.token_amount ? `${r.token_amount} ${r.token_symbol ?? "tokens"}` : "") ||
        (r.custom_message ? "Message" : "Reward");
      const list = rewardMap.get(r.participant_id) ?? [];
      list.push(`${r.date_sent.toISOString().slice(0, 10)} ${what}`);
      rewardMap.set(r.participant_id, list);
    }

    // Build CSV
    const headers = [
      "Name",
      "Email",
      "Date Joined",
      "Shares",
      "Clicks",
      "Referrals",
      "Wallet Address",
      "IP Address",
      "Signup URL",
      "Referral URL",
      "Rewards Earned",
      "Reward Details",
    ];

    const rows = participants.map((p) => [
      `"${(p.name || "").replace(/"/g, '""')}"`,
      `"${(p.email || "").replace(/"/g, '""')}"`,
      p.date_signedup.toISOString(),
      String(shareMap.get(p.id)?.shares || 0),
      String(shareMap.get(p.id)?.clicks || 0),
      String(referralMap.get(p.id) || 0),
      `"${(p.wallet_address || "").replace(/"/g, '""')}"`,
      `"${(p.ip_address || "").replace(/"/g, '""')}"`,
      `"${(p.signup_url || "").replace(/"/g, '""')}"`,
      `"${(p.referral_url || "").replace(/"/g, '""')}"`,
      String(rewardMap.get(p.id)?.length || 0),
      `"${(rewardMap.get(p.id) ?? []).join("; ").replace(/"/g, '""')}"`,
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="campaign-${id}-participants.csv"`,
      },
    });
  } catch (error) {
    console.error("Error exporting participants:", error);
    return NextResponse.json(
      { error: "Failed to export participants" },
      { status: 500 }
    );
  }
}
