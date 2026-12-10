import { describe, it, expect, vi, afterEach } from "vitest";
import { funnelPct } from "./traction-report";

const queryRaw = vi.fn();
const getExcludedMemberIds = vi.fn(async () => [1, 2, 20]);
const computeActiveMrr = vi.fn(async (_opts?: unknown) => 0);

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: (query: unknown) => queryRaw(query),
  },
}));

vi.mock("@/lib/mrr", () => ({
  computeActiveMrr: (opts?: unknown) => computeActiveMrr(opts),
}));

vi.mock("@/lib/platform-admin", () => ({
  getExcludedMemberIds: () => getExcludedMemberIds(),
}));

describe("funnelPct", () => {
  it("formats rates the traction page shows", () => {
    expect(funnelPct(3704, 3704)).toBe("100%");
    expect(funnelPct(265, 3704)).toBe("7.2%");
    expect(funnelPct(0, 3704)).toBe("0.0%");
    expect(funnelPct(1, 0)).toBe("–");
  });
});

describe("getTractionReport", () => {
  afterEach(() => {
    queryRaw.mockReset();
  });

  it("excludes admin ids, uses completed payments only, and splits customer vs inventory", async () => {
    const emptyCounts = {
      members: 0,
      verified: 0,
      brands: 0,
      campaigns: 0,
      public_campaigns: 0,
      all_participants: 100,
      all_emails: 80,
      customer_participants: 5,
      customer_emails: 5,
      referred: 0,
      shares: 0,
      clicks: 0,
      rewards: 0,
      pay_completed: 0,
      pay_amount: 0,
    };
    const flattenSql = (q: unknown): string => {
      if (!q || typeof q !== "object") return String(q ?? "");
      const sql = q as { strings?: unknown[]; values?: unknown[] };
      const head = Array.isArray(sql.strings) ? sql.strings.join("?") : "";
      const tail = Array.isArray(sql.values) ? sql.values.map(flattenSql).join(" ") : "";
      return `${head} ${tail}`;
    };

    queryRaw.mockResolvedValue([emptyCounts]);

    const { getTractionReport } = await import("./traction-report");
    const report = await getTractionReport({
      now: new Date("2026-12-09T18:00:00Z"),
      months: 2,
    });

    expect(computeActiveMrr).toHaveBeenCalledWith({ excludeMemberIds: [1, 2, 20] });
    expect(report.excludedMembers).toBe(3);
    expect(report.mrr).toBe(0);
    expect(report.since).toBe("2026-10-09T00:00:00.000Z");
    expect(report.totals.customerParticipants).toBe(5);
    expect(report.totals.allParticipants).toBe(100);
    expect(report.totals.customerParticipants).toBeLessThan(
      report.totals.allParticipants,
    );
    expect(report.funnel.paidCompleted).toBe(0);
    expect(report.slices).toHaveLength(3);

    const sqlTexts = queryRaw.mock.calls.map((call) => flattenSql(call[0]));
    expect(sqlTexts.some((s) => s.includes("NOT IN"))).toBe(true);
    expect(sqlTexts.some((s) => s.includes("LOWER(mp.status) = 'completed'"))).toBe(
      true,
    );
  });
});
