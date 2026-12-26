import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  codes: [] as { id: number; code: string; is_used: boolean }[],
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    campaign_coupons: {
      findFirst: async ({ where }: { where: { id?: { notIn: number[] } } }) => {
        const c = db.codes.find((x) => !x.is_used && !where.id?.notIn.includes(x.id));
        const seen = c ? { ...c } : null;
        await new Promise((r) => setTimeout(r, 1)); // everyone sees the same free code
        return seen;
      },
    },
    $executeRaw: async (_sql: unknown, id: number) => {
      const c = db.codes.find((x) => x.id === id)!;
      if (c.is_used) return 0;
      c.is_used = true;
      return 1;
    },
  },
}));

import { claimCoupon } from "./campaign-reward";

describe("claimCoupon", () => {
  beforeEach(() => {
    db.codes = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, code: `C${i + 1}`, is_used: false }));
  });

  it("never gives two people the same code", async () => {
    const got = await Promise.all(Array.from({ length: 7 }, () => claimCoupon(1)));
    const codes = got.flatMap((c) => (c ? [c.code] : []));
    expect(new Set(codes).size).toBe(5);
    expect(codes).toHaveLength(5);
    expect(got.filter((c) => c === null)).toHaveLength(2);
  });
});
