import { describe, expect, it } from "vitest";
import {
  asNumber,
  formatSliceLabel,
  isCompletedPaymentStatus,
  lastMonthsRange,
  monthSlices,
  rollingMonthsAgo,
  startOfUtcDay,
  utcTomorrow,
} from "./traction-windows";

describe("last two months window", () => {
  it("9 Dec minus 2 months is 9 Oct through end of 9 Dec", () => {
    const now = new Date("2026-12-09T18:42:00Z");
    const { since, until } = lastMonthsRange(now, 2);
    expect(since.toISOString()).toBe("2026-10-09T00:00:00.000Z");
    expect(until.toISOString()).toBe("2026-12-10T00:00:00.000Z");
  });

  it("splits into a partial first month, full November, and a partial December", () => {
    const slices = monthSlices(
      new Date("2026-10-09T00:00:00Z"),
      new Date("2026-12-10T00:00:00Z"),
    );
    expect(slices.map((s) => s.label)).toEqual([
      "Oct 9–31",
      "November",
      "Dec 1–9",
    ]);
    expect(slices[1].start.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(slices[1].end.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("labels a full calendar month by its long name", () => {
    expect(
      formatSliceLabel(
        new Date("2026-11-01T00:00:00Z"),
        new Date("2026-12-01T00:00:00Z"),
      ),
    ).toBe("November");
  });
});

describe("rollingMonthsAgo", () => {
  it("is calendar subtract on the UTC day", () => {
    expect(rollingMonthsAgo(new Date("2026-12-09T23:00:00Z"), 2).toISOString()).toBe(
      "2026-10-09T00:00:00.000Z",
    );
  });
});

describe("startOfUtcDay / utcTomorrow", () => {
  it("drops the time and exclusive-ends tomorrow", () => {
    const now = new Date("2026-12-10T06:43:00Z");
    expect(startOfUtcDay(now).toISOString()).toBe("2026-12-10T00:00:00.000Z");
    expect(utcTomorrow(now).toISOString()).toBe("2026-12-11T00:00:00.000Z");
  });
});

describe("isCompletedPaymentStatus", () => {
  it("counts only completed, not Active or Cancelled stamps", () => {
    expect(isCompletedPaymentStatus("completed")).toBe(true);
    expect(isCompletedPaymentStatus("Completed")).toBe(true);
    expect(isCompletedPaymentStatus("Active")).toBe(false);
    expect(isCompletedPaymentStatus("Cancelled")).toBe(false);
    expect(isCompletedPaymentStatus(null)).toBe(false);
  });
});

describe("asNumber", () => {
  it("coerces bigint, decimal strings, and null", () => {
    expect(asNumber(10n)).toBe(10);
    expect(asNumber("619")).toBe(619);
    expect(asNumber("9.5")).toBe(9.5);
    expect(asNumber(null)).toBe(0);
    expect(asNumber(undefined)).toBe(0);
  });
});
