import { NextRequest, NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCampaignByIdIfAccessible } from "@/lib/brand-access";
import {
  isBrandGrowthEntitled,
  subscriptionRequiredResponse,
} from "@/lib/member-subscription";
import { sanitizeRewardInput } from "@/lib/reward-types";
import { sanitizeWidgetSettings } from "@/lib/widget-settings";
import { denyIfBrandDomainUnverified } from "@/lib/domain-verify";
import { isSaleCampaign, parseGoal, setSaleGoal } from "@/lib/sale-goal";
import { campaignsWithViews, deleteImpressions } from "@/lib/widget-impressions";

/** Deleting a campaign clears its view log after the response is sent. */
export const maxDuration = 300;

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
  const isAdmin = Boolean((session.user as { isAdmin?: boolean }).isAdmin);

  try {
    const campaign = await getCampaignByIdIfAccessible(id, memberId, isAdmin);
    if (!campaign) {
      return NextResponse.json(
        { error: "Campaign not found" },
        { status: 404 }
      );
    }

    // Get related data
    const [perSale, widget, reward, emailContent, socialContent, campaignType, rewardType, rewardTypes, campaignTypes, coupons] =
      await Promise.all([
        isSaleCampaign(id),
        prisma.campaign_widget.findFirst({ where: { campaign_id: id } }),
        prisma.campaign_reward.findFirst({ where: { campaign_id: id } }),
        prisma.campaign_email_content.findMany({ where: { campaign_id: id } }),
        prisma.campaign_social_content.findMany({ where: { campaign_id: id } }),
        prisma.campaign_types.findFirst({ where: { id: campaign.type_id } }),
        prisma.reward_types.findFirst({ where: { id: campaign.reward_type } }),
        prisma.reward_types.findMany({ orderBy: { name: "asc" } }),
        prisma.campaign_types.findMany({
          select: { id: true, name: true },
          orderBy: { id: "asc" },
        }),
        prisma.campaign_coupons.findMany({
          where: { campaign_id: id },
          select: { id: true, code: true, is_used: true },
          orderBy: { id: "desc" },
        }),
      ]);

    return NextResponse.json({
      ...campaign,
      ...(perSale ? { goal_type: "sale" } : {}),
      widget,
      reward,
      emailContent,
      socialContent,
      typeName: campaignType?.name || "Unknown",
      rewardTypeName: rewardType?.name || "Unknown",
      rewardTypes: rewardTypes.map((t) => ({
        id: t.id,
        name: t.name,
        has_value: t.has_value ?? false,
      })),
      campaignTypes: campaignTypes.map((t) => ({ id: t.id, name: t.name })),
      couponStats: {
        total: coupons.length,
        available: coupons.filter((c) => !c.is_used).length,
      },
      couponList: coupons.map((c) => ({
        id: c.id,
        code: c.code,
        is_used: Boolean(c.is_used),
      })),
    });
  } catch (error) {
    console.error("Error fetching campaign:", error);
    return NextResponse.json(
      { error: "Failed to fetch campaign" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ campaignId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { campaignId } = await params;
  const memberId = parseInt(session.user.id, 10);
  const id = parseInt(campaignId, 10);
  const isAdmin = Boolean((session.user as { isAdmin?: boolean }).isAdmin);

  try {
    const campaign = await getCampaignByIdIfAccessible(id, memberId, isAdmin);
    if (!campaign) {
      return NextResponse.json(
        { error: "Campaign not found" },
        { status: 404 }
      );
    }

    const body = await request.json();
    const paid = isAdmin || (await isBrandGrowthEntitled(campaign.url_id));
    const {
      name,
      type_id,
      goal_type,
      num_visits,
      num_signups,
      reward_type,
      reward_notify_subject,
      reward_notify_message,
      campaign_entry_subject,
      campaign_entry_message,
      publish,
      allow_email,
      topbar_link,
      twoway_reward_notify_subject,
      twoway_reward_notify_message,
    } = body;
    const resolvedPublish =
      publish !== undefined
        ? String(publish)
        : String(campaign.publish || "private");
    if (resolvedPublish === "public" && !paid) {
      return subscriptionRequiredResponse();
    }
    if (resolvedPublish === "public") {
      const unverified = await denyIfBrandDomainUnverified(campaign.url_id);
      if (unverified) return unverified;
    }

    const goal = goal_type === undefined ? undefined : parseGoal(goal_type);
    if (goal === null) {
      return NextResponse.json({ error: "Pick visits, signups or sales as the goal" }, { status: 400 });
    }
    // Before the update, so a campaign never goes live with the wrong goal.
    if (goal) await setSaleGoal(id, goal.sale);
    const updated = await prisma.member_campaigns.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(type_id !== undefined && { type_id: parseInt(type_id, 10) }),
        ...(goal && { goal_type: goal.goalType }),
        ...(num_visits !== undefined && {
          num_visits: num_visits ? parseInt(num_visits, 10) : null,
        }),
        ...(num_signups !== undefined && {
          num_signups: num_signups ? parseInt(num_signups, 10) : null,
        }),
        ...(reward_type !== undefined && {
          reward_type: parseInt(reward_type, 10),
        }),
        ...(reward_notify_subject !== undefined && { reward_notify_subject }),
        ...(reward_notify_message !== undefined && { reward_notify_message }),
        ...(campaign_entry_subject !== undefined && { campaign_entry_subject }),
        ...(campaign_entry_message !== undefined && { campaign_entry_message }),
        ...(publish !== undefined && { publish }),
        ...(allow_email !== undefined && { allow_email }),
        ...(topbar_link !== undefined && { topbar_link }),
        ...(twoway_reward_notify_subject !== undefined && {
          twoway_reward_notify_subject,
        }),
        ...(twoway_reward_notify_message !== undefined && {
          twoway_reward_notify_message,
        }),
      },
    });

    // Update widget if provided (whitelisted + sanitized to prevent mass-assignment)
    if (body.widget) {
      const widgetData = sanitizeWidgetSettings(body.widget);
      if (Object.keys(widgetData).length > 0) {
        await prisma.campaign_widget.updateMany({
          where: { campaign_id: id },
          data: widgetData,
        });
      }
    }

    // Update reward if provided — upsert so a row is created when missing
    // (mirrors the PHP CampaignReward save, which creates the row on first edit).
    if (body.reward && typeof body.reward === "object") {
      const rewardInput = sanitizeRewardInput(body.reward);
      const existing = await prisma.campaign_reward.findFirst({
        where: { campaign_id: id },
        select: { id: true },
      });
      if (existing) {
        await prisma.campaign_reward.update({
          where: { id: existing.id },
          data: rewardInput,
        });
      } else {
        await prisma.campaign_reward.create({
          data: { campaign_id: id, ...rewardInput },
        });
      }
    }

    // Update email content if provided
    if (body.emailContent) {
      for (const email of body.emailContent) {
        if (email.id) {
          await prisma.campaign_email_content.update({
            where: { id: email.id },
            data: { subject: email.subject, template: email.template },
          });
        } else {
          await prisma.campaign_email_content.create({
            data: {
              campaign_id: id,
              subject: email.subject,
              template: email.template,
            },
          });
        }
      }
    }

    // Update social content if provided (Step 3 — Want to Share?)
    if (body.socialContent) {
      for (const social of body.socialContent) {
        if (social.id) {
          await prisma.campaign_social_content.update({
            where: { id: social.id },
            data: {
              url: social.url,
              description: social.description,
              image_url: social.image_url ?? null,
            },
          });
        } else if (social.url || social.description) {
          await prisma.campaign_social_content.create({
            data: {
              campaign_id: id,
              url: social.url ?? "",
              description: social.description ?? "",
              image_url: social.image_url ?? null,
            },
          });
        }
      }
    }

    // Add coupons if provided (skip blanks and codes already on file)
    if (body.coupons && Array.isArray(body.coupons)) {
      const incoming = Array.from(
        new Set(
          body.coupons
            .map((code: unknown) => String(code).trim().slice(0, 100))
            .filter(Boolean)
        )
      ) as string[];
      if (incoming.length > 0) {
        const existingCodes = await prisma.campaign_coupons.findMany({
          where: { campaign_id: id, code: { in: incoming } },
          select: { code: true },
        });
        const existingSet = new Set(existingCodes.map((c) => c.code));
        const couponData = incoming
          .filter((code) => !existingSet.has(code))
          .map((code) => ({ campaign_id: id, code, is_used: false }));
        if (couponData.length > 0) {
          await prisma.campaign_coupons.createMany({ data: couponData });
        }
      }
    }

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating campaign:", error);
    return NextResponse.json(
      { error: "Failed to update campaign" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ campaignId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { campaignId } = await params;
  const memberId = parseInt(session.user.id, 10);
  const id = parseInt(campaignId, 10);
  const isAdmin = Boolean((session.user as { isAdmin?: boolean }).isAdmin);

  try {
    const campaign = await getCampaignByIdIfAccessible(id, memberId, isAdmin);
    if (!campaign) {
      return NextResponse.json(
        { error: "Campaign not found" },
        { status: 404 }
      );
    }

    const viewed = await campaignsWithViews([id]);

    // Delete related records first
    await Promise.all([
      prisma.campaign_widget.deleteMany({ where: { campaign_id: id } }),
      prisma.campaign_reward.deleteMany({ where: { campaign_id: id } }),
      prisma.campaign_email_content.deleteMany({ where: { campaign_id: id } }),
      prisma.campaign_social_content.deleteMany({ where: { campaign_id: id } }),
      prisma.campaign_coupons.deleteMany({ where: { campaign_id: id } }),
      prisma.participants_share.deleteMany({ where: { campaign_id: id } }),
      prisma.campaign_participants.deleteMany({ where: { campaign_id: id } }),
      prisma.campaign_widget_impressions_count.deleteMany({
        where: { campaign_id: id },
      }),
    ]);

    await setSaleGoal(id, false);
    await prisma.member_campaigns.delete({ where: { id } });
    after(() => deleteImpressions(viewed));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting campaign:", error);
    return NextResponse.json(
      { error: "Failed to delete campaign" },
      { status: 500 }
    );
  }
}
