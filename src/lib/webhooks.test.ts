import crypto from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Delivery = {
  id: number; webhook_id: number; member_id: number; event_id: string; event_type: string;
  payload: string; attempts: number; status: string; next_attempt_at: Date; last_error: string | null;
};
const db = vi.hoisted(() => ({ rows: [] as Delivery[], hooks: [] as { id: number; member_id: number; link: string }[] }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    member_zapier: { findMany: async () => db.hooks },
    webhook_deliveries: {
      create: async ({ data }: { data: Omit<Delivery, "id" | "status"> }) => {
        db.rows.push({ id: db.rows.length + 1, status: "pending", ...data });
      },
      findMany: async ({ where }: { where: { next_attempt_at: { lte: Date } } }) =>
        db.rows
          .filter((r) => r.status === "pending" && r.next_attempt_at <= where.next_attempt_at.lte)
          .map((r) => ({ ...r })),
      updateMany: async ({ where, data }: { where: Partial<Delivery>; data: Partial<Delivery> }) => {
        const hit = db.rows.filter((r) =>
          Object.entries(where).every(([k, v]) => r[k as keyof Delivery] === v),
        );
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      },
      deleteMany: async ({ where }: { where: { id?: number } }) => {
        if (where.id) db.rows = db.rows.filter((r) => r.id !== where.id);
      },
    },
  },
}));

import { MAX_ATTEMPTS, retryDueWebhooks, sendEvent, webhookSecret, webhookUrlProblem } from "./webhooks";

const hook = { id: 1, member_id: 7, link: "https://hooks.example.com/a" };
const event = { type: "participant.reward", timestamp: "2026-12-26T00:00:00Z", data: { reward_id: 9 } } as never;
const later = (ms: number) => new Date(Date.now() + ms);
const DAY = 86_400_000;
let answers: (number | "down")[];
const calls: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
  vi.stubEnv("WEBHOOK_SIGNING_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  db.rows = [];
  db.hooks = [hook];
  answers = [];
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const a = answers.shift() ?? 200;
    if (a === "down") throw new Error("connect refused");
    return new Response(null, { status: a });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("webhooks", () => {
  it("signs the exact body, the way the docs say to check it", async () => {
    await sendEvent([hook], event);
    const headers = calls[0].init.headers as Record<string, string>;
    const [t, v1] = headers["X-Referrals-Signature"].split(",").map((p) => p.split("=")[1]);
    const expected = crypto
      .createHmac("sha256", webhookSecret(hook)!)
      .update(`${t}.${calls[0].init.body}`)
      .digest("hex");
    expect(v1).toBe(expected);
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({
      id: headers["X-Referrals-Event-Id"],
      type: "participant.reward",
    });
    expect(db.rows).toHaveLength(0);
  });

  it("gives every webhook its own secret", () => {
    const secrets = [hook, { id: 2, member_id: 7 }, { id: 1, member_id: 8 }].map(webhookSecret);
    expect(new Set(secrets).size).toBe(3);
  });

  it("one broken receiver doesn't stop the others", async () => {
    answers = ["down", 200];
    const r = await sendEvent([hook, { ...hook, id: 2 }], event);
    expect(r).toMatchObject({ sent: 1, failed: 1 });
    expect(db.rows).toHaveLength(1);
  });

  it("sends a failed event again with the same id and body, then forgets it", async () => {
    answers = [500, 200];
    await sendEvent([hook], event);
    expect(await retryDueWebhooks()).toMatchObject({ delivered: 0 }); // not due yet
    expect(await retryDueWebhooks(later(6 * 60_000))).toMatchObject({ delivered: 1 });
    expect(calls).toHaveLength(2);
    expect(calls[1].init.body).toBe(calls[0].init.body);
    expect(db.rows).toHaveLength(0);
  });

  it("stops after the last attempt", async () => {
    answers = Array(20).fill("down");
    await sendEvent([hook], event);
    for (let i = 1; i <= 10; i++) await retryDueWebhooks(later(i * 2 * DAY));
    expect(calls).toHaveLength(MAX_ATTEMPTS);
    expect(db.rows[0]).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS });
  });

  it("two overlapping runs send it once", async () => {
    answers = [500];
    await sendEvent([hook], event);
    await Promise.all([retryDueWebhooks(later(DAY)), retryDueWebhooks(later(DAY))]);
    expect(calls).toHaveLength(2);
  });

  it("drops what's waiting for a webhook that was deleted", async () => {
    answers = [500];
    await sendEvent([hook], event);
    db.hooks = [];
    expect(await retryDueWebhooks(later(DAY))).toMatchObject({ dropped: 1 });
    expect(calls).toHaveLength(1);
  });

  it("checks webhook addresses", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(webhookUrlProblem("https://hooks.example.com/x")).toBeNull();
    for (const bad of ["", "nope", "ftp://x.com", "http://localhost/x", "http://169.254.169.254/", `https://x.com/${"a".repeat(260)}`]) {
      expect(webhookUrlProblem(bad)).not.toBeNull();
    }
  });
});
