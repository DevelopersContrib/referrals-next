import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { encryptShareCode } from "@/lib/encryption";

const db = vi.hoisted(() => ({
  member_campaigns: { findFirst: vi.fn() },
  campaign_participants: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  participants_rewards: { findFirst: vi.fn() },
  member_keys: { findFirst: vi.fn() },
  api_call_history: { create: vi.fn() },
}));
const m = vi.hoisted(() => ({ live: vi.fn(), reward: vi.fn(), effects: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/campaign-live", () => ({ isCampaignPubliclyLive: m.live }));
vi.mock("@/lib/campaign-reward", () => ({ tryRewardReferrerAfterSignup: m.reward }));
vi.mock("@/lib/signup-side-effects", () => ({ fireSignupSideEffects: m.effects }));
vi.mock("@/lib/widget-share-tracking", () => ({
  SHARE_SOCIAL_DIRECT: 8,
  ensureParticipantShare: async () => ({ url: "https://www.referrals.com/t/new" }),
}));
vi.mock("@/lib/member-subscription", () => ({
  assertCanAcceptParticipant: async () => ({ ok: true }),
  participantCapApiError: vi.fn(),
  programNotLiveMessage: () => "This campaign isn't live yet.",
}));

import { POST } from "./route";

const link = `https://www.referrals.com/t/${encryptShareCode("612:8:13717")}`;

function call(body: object, headers: Record<string, string> = { "x-api-key": "k" }) {
  return POST(
    new NextRequest("https://www.referrals.com/api/v1/signups/referral", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /v1/signups/referral", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.member_keys.findFirst.mockResolvedValue({ userid: 7 });
    db.member_campaigns.findFirst.mockResolvedValue({ id: 612, member_id: 7, url_id: 3, goal_type: "signup" });
    db.campaign_participants.findFirst.mockImplementation(async ({ where }) =>
      where.id === 13717 ? { id: 13717, email: "a@example.com" } : null,
    );
    db.campaign_participants.create.mockImplementation(async ({ data }) => ({ id: 55, ...data }));
    db.participants_rewards.findFirst.mockResolvedValue(null);
    m.live.mockResolvedValue(true);
    m.reward.mockResolvedValue({ referrer: { type: "coupon", code: "SAVE20" } });
  });

  it("records the friend, rewards the referrer and returns a share link", async () => {
    const res = await call({ code: link, email: " Friend@Example.com", name: "Sam" });
    expect(res.status).toBe(201);
    const { data } = await res.json();
    expect(data).toMatchObject({ id: 55, share_url: "https://www.referrals.com/t/new", reward: { code: "SAVE20" } });
    expect(db.campaign_participants.create.mock.calls[0][0].data).toMatchObject({
      email: "friend@example.com",
      invited_by: 13717,
    });
    expect(m.reward).toHaveBeenCalledWith(expect.objectContaining({ notify: true }));
    expect(m.effects).toHaveBeenCalledOnce();
  });

  it("only looks for campaigns the key's owner has", async () => {
    db.member_campaigns.findFirst.mockResolvedValue(null);
    expect((await call({ code: link, email: "f@example.com", name: "Sam" })).status).toBe(404);
    expect(db.member_campaigns.findFirst.mock.calls[0][0].where).toEqual({ id: 612, member_id: 7 });
    expect(db.campaign_participants.create).not.toHaveBeenCalled();
  });

  it("accepts the documented referral_code name and a Bearer key", async () => {
    const res = await call(
      { referral_code: link, email: "f@example.com", name: "Sam" },
      { authorization: "Bearer k" },
    );
    expect(res.status).toBe(201);
    expect(db.member_keys.findFirst).toHaveBeenCalledWith({ where: { api_key: "k" } });
  });

  it("refuses a private campaign, a bad email, a bad code and self-referral", async () => {
    expect((await call({ code: link, email: "nope", name: "Sam" })).status).toBe(400);
    expect((await call({ code: "junk", email: "f@example.com", name: "Sam" })).status).toBe(400);
    expect((await call({ code: link, email: "A@example.com", name: "Sam" })).status).toBe(400);
    m.live.mockResolvedValue(false);
    expect((await call({ code: link, email: "f@example.com", name: "Sam" })).status).toBe(403);
    expect(db.campaign_participants.create).not.toHaveBeenCalled();
  });
});
