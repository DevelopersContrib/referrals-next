import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptShareCode } from "@/lib/encryption";

/**
 * A small in-memory stand-in for the database. Like production, participants,
 * coupons and rewards never roll back; locked sale rows make callers queue.
 */
type Row = Record<string, unknown> & { id: number };
const t = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  crash: null as null | "afterReward",
  sale: true,
  reward: 5,
}));
const m = vi.hoisted(() => ({ live: vi.fn(), notify: vi.fn(), effects: vi.fn() }));

const tick = () => new Promise((r) => setTimeout(r, 1));

vi.mock("@/lib/prisma", () => {
  const match = (row: Row, where: Record<string, unknown> = {}) =>
    Object.entries(where).every(([k, v]) => {
      const x = row[k] as number;
      if (v && typeof v === "object" && !(v instanceof Date)) {
        const c = v as { notIn?: number[]; gte?: Date };
        if (c.notIn && c.notIn.includes(x)) return false;
        if (c.gte && (x as unknown as Date) < c.gte) return false;
        return true;
      }
      return x === v;
    });
  const model = (name: string) => {
    const rows = () => (t.tables[name] ??= []);
    const flat = (w: Record<string, unknown>) =>
      (w.campaign_id_order_id as Record<string, unknown>) ?? w;
    const find = async ({ where }: { where: Record<string, unknown> }) => {
      await tick();
      const r = rows().find((x) => match(x, flat(where)));
      return r ? { ...r } : null;
    };
    return {
      findFirst: find,
      findUnique: find,
      findUniqueOrThrow: async (a: { where: Record<string, unknown> }) => {
        const r = await find(a);
        if (!r) throw new Error("not found");
        return r;
      },
      count: async ({ where }: { where: Record<string, unknown> }) =>
        rows().filter((x) => match(x, where)).length,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        await tick();
        if (
          name === "campaign_sales" &&
          rows().some((x) => x.campaign_id === data.campaign_id && x.order_id === data.order_id)
        ) {
          throw Object.assign(new Error("Unique"), { code: "P2002" });
        }
        const row = {
          id: rows().length + 1,
          reward_id: null,
          buyer_id: null,
          invited_by: null,
          created_at: new Date(),
          date_sent: new Date(),
          ...data,
        } as Row;
        rows().push(row);
        if (name === "participants_rewards" && t.crash === "afterReward") {
          t.crash = null;
          throw new Error("server stopped");
        }
        return { ...row };
      },
      update: async ({ where, data }: { where: { id: number }; data: object }) => {
        await tick();
        const r = rows().find((x) => x.id === where.id)!;
        Object.assign(r, data);
        return { ...r };
      },
    };
  };
  const client: Record<string, unknown> = {
    $queryRaw: async (_sql: unknown, referrerId: number) =>
      t.tables.campaign_sales.filter((s) => s.referrer_id === referrerId).map((s) => ({ ...s })),
    $executeRaw: async (_sql: unknown, id: number) => {
      const c = t.tables.campaign_coupons.find((x) => x.id === id);
      if (!c || c.is_used) return 0;
      c.is_used = true;
      return 1;
    },
  };
  const db: Record<string, unknown> = new Proxy(client, {
    get: (o, k: string) => (o[k] ??= model(k)),
  });
  let queue: Promise<unknown> = Promise.resolve();
  client.$transaction = (fn: (tx: unknown) => Promise<unknown>) => {
    const run = queue.then(() => fn(db));
    queue = run.catch(() => {});
    return run;
  };
  return { prisma: db };
});
vi.mock("@/lib/campaign-live", () => ({ isCampaignPubliclyLive: m.live }));
vi.mock("@/lib/signup-side-effects", () => ({ fireSignupSideEffects: m.effects }));
vi.mock("@/lib/sale-goal", () => ({ isSaleCampaign: async () => t.sale, isMissingTable: () => false }));
vi.mock("@/lib/member-subscription", () => ({
  assertCanAcceptParticipant: async () => ({ ok: true }),
  programNotLiveMessage: () => "This campaign isn't live yet.",
}));
vi.mock("@/lib/campaign-reward", async (original) => ({
  ...(await original<typeof import("@/lib/campaign-reward")>()),
  notifyParticipantReward: m.notify,
}));

import { recordSale } from "./campaign-sale";

const code = `https://www.referrals.com/t/${encryptShareCode("612:8:1")}`;
const order = (id: string, extra: object = {}) => ({ code, order_id: id, email: "buyer@example.com", ...extra });
const rewards = () => t.tables.participants_rewards;

beforeEach(() => {
  vi.clearAllMocks();
  m.live.mockResolvedValue(true);
  t.crash = null;
  t.sale = true;
  t.tables = {
    member_campaigns: [{ id: 612, member_id: 7, url_id: 3, reward_type: 5, goal_type: "signup" }],
    campaign_reward: [{ id: 1, campaign_id: 612, cash_value: 25 }],
    campaign_participants: [
      { id: 1, campaign_id: 612, email: "ref@example.com", name: "Ref", invited_by: null },
    ],
    participants_rewards: [],
    campaign_sales: [],
    campaign_coupons: [],
  };
});

describe("recordSale", () => {
  it("rewards the referrer for every order", async () => {
    const a = await recordSale(7, order("A1"));
    const b = await recordSale(7, order("A2"));
    expect(a).toMatchObject({ ok: true, created: true, referrerId: 1, reward: { type: "cash", value: 25 } });
    expect(b).toMatchObject({ ok: true, created: true, referrerId: 1 });
    expect(rewards()).toHaveLength(2);
    expect(t.tables.campaign_participants).toHaveLength(2);
    expect(m.notify).toHaveBeenCalledTimes(2);
  });

  it("pays once when the same order is sent again", async () => {
    const first = await recordSale(7, order("A1"));
    const again = await recordSale(7, order("A1"));
    expect(again).toMatchObject({ ok: true, created: false, duplicate: true });
    expect(again.ok && first.ok && again.rewardId === first.rewardId).toBe(true);
    expect(rewards()).toHaveLength(1);
    expect(m.notify).toHaveBeenCalledTimes(1);
  });

  it("pays once when identical calls arrive together", async () => {
    const all = await Promise.all(Array.from({ length: 8 }, () => recordSale(7, order("A1"))));
    expect(all.filter((r) => r.ok && r.created)).toHaveLength(1);
    expect(all.every((r) => r.ok && r.rewardId === 1)).toBe(true);
    expect(rewards()).toHaveLength(1);
    expect(t.tables.campaign_participants).toHaveLength(2);
  });

  it("adds a new buyer once when two of their orders arrive together", async () => {
    await Promise.all([recordSale(7, order("A1")), recordSale(7, order("A2"))]);
    expect(rewards()).toHaveLength(2);
    expect(t.tables.campaign_participants).toHaveLength(2);
    expect(m.effects).toHaveBeenCalledTimes(1);
  });

  it("doesn't pay again after stopping right after the reward was saved", async () => {
    t.crash = "afterReward";
    await expect(recordSale(7, order("A1"))).rejects.toThrow("server stopped");
    expect(await recordSale(7, order("A1"))).toMatchObject({ ok: true, rewardId: 1 });
    expect(rewards()).toHaveLength(1);
    // The next order still earns its own.
    await recordSale(7, order("A2"));
    expect(rewards()).toHaveLength(2);
  });

  it("credits whoever invited the buyer weeks ago, with no code", async () => {
    t.tables.campaign_participants.push({
      id: 2, campaign_id: 612, email: "buyer@example.com", name: "B", invited_by: 1,
    });
    const r = await recordSale(7, { campaign_id: 612, order_id: "A1", email: " Buyer@Example.com " });
    expect(r).toMatchObject({ ok: true, created: true, referrerId: 1, buyerId: 2 });
  });

  it("gives nothing for a buyer nobody referred", async () => {
    const r = await recordSale(7, { campaign_id: 612, order_id: "A1", email: "x@example.com" });
    expect(r).toMatchObject({ ok: true, referrerId: null, rewardId: null });
    expect(rewards()).toHaveLength(0);
  });

  it("gives each sale its own coupon, and picks the order up once codes are added", async () => {
    t.tables.member_campaigns[0].reward_type = 1;
    t.tables.campaign_coupons = [{ id: 1, campaign_id: 612, code: "ONE", is_used: false }];
    expect(await recordSale(7, order("A1"))).toMatchObject({ ok: true, reward: { code: "ONE" } });
    expect(await recordSale(7, order("A2"))).toMatchObject({ ok: false, httpStatus: 409, code: "NO_COUPONS" });
    t.tables.campaign_coupons.push({ id: 2, campaign_id: 612, code: "TWO", is_used: false });
    expect(await recordSale(7, order("A2"))).toMatchObject({ ok: true, reward: { code: "TWO" } });
    expect(rewards()).toHaveLength(2);
  });

  it.each([
    ["no order_id", { order_id: "" }, 400],
    ["bad email", { email: "nope" }, 400],
    ["negative amount", { amount: -1 }, 400],
    ["bad currency", { currency: "dollars" }, 400],
    ["bad code", { code: "junk" }, 400],
    ["own purchase", { email: "ref@example.com" }, 400],
    ["code from another campaign", { campaign_id: 9 }, 400],
  ])("refuses %s", async (_name, extra, status) => {
    expect(await recordSale(7, order("A1", extra))).toMatchObject({ ok: false, httpStatus: status });
    expect(rewards()).toHaveLength(0);
    expect(t.tables.campaign_sales).toHaveLength(0);
  });

  it("refuses another member's campaign, a sign-up campaign and one that isn't live", async () => {
    expect(await recordSale(8, order("A1"))).toMatchObject({ httpStatus: 404 });
    t.sale = false;
    expect(await recordSale(7, order("A1"))).toMatchObject({ code: "NOT_A_SALES_CAMPAIGN" });
    t.sale = true;
    m.live.mockResolvedValue(false);
    expect(await recordSale(7, order("A1"))).toMatchObject({ httpStatus: 403 });
    expect(rewards()).toHaveLength(0);
  });
});
