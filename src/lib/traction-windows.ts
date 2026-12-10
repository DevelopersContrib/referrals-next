/** UTC calendar helpers for the admin traction report. */

const SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export type TractionWindow = {
  label: string;
  start: Date;
  end: Date;
};

export function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function addUtcDays(d: Date, days: number): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days),
  );
}

/** Exclusive end of the UTC day that contains `now`. */
export function utcTomorrow(now: Date): Date {
  return addUtcDays(startOfUtcDay(now), 1);
}

/**
 * Calendar subtract: 9 Dec minus 2 months is 9 Oct.
 * JS Date overflows (31 Jan minus 1 month → 3 Mar) — that is acceptable here.
 */
export function rollingMonthsAgo(now: Date, months: number): Date {
  const day = startOfUtcDay(now);
  return new Date(
    Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - months, day.getUTCDate()),
  );
}

export function lastMonthsRange(
  now: Date,
  months: number,
): { since: Date; until: Date } {
  const until = utcTomorrow(now);
  const since = rollingMonthsAgo(now, months);
  return { since, until };
}

function isFullCalendarMonth(start: Date, endExclusive: Date): boolean {
  if (start.getUTCDate() !== 1 || endExclusive.getUTCDate() !== 1) return false;
  const next = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1),
  );
  return next.getTime() === endExclusive.getTime();
}

export function formatSliceLabel(start: Date, endExclusive: Date): string {
  const last = new Date(endExclusive.getTime() - 1);
  if (isFullCalendarMonth(start, endExclusive)) {
    return LONG[start.getUTCMonth()];
  }
  if (
    start.getUTCMonth() === last.getUTCMonth() &&
    start.getUTCFullYear() === last.getUTCFullYear()
  ) {
    return `${SHORT[start.getUTCMonth()]} ${start.getUTCDate()}–${last.getUTCDate()}`;
  }
  return `${SHORT[start.getUTCMonth()]} ${start.getUTCDate()} – ${SHORT[last.getUTCMonth()]} ${last.getUTCDate()}`;
}

/** Calendar-month buckets covering [since, until). First/last months may be partial. */
export function monthSlices(since: Date, untilExclusive: Date): TractionWindow[] {
  const start = startOfUtcDay(since);
  const end = startOfUtcDay(untilExclusive);
  if (start.getTime() >= end.getTime()) return [];

  const slices: TractionWindow[] = [];
  let cursor = start;
  while (cursor.getTime() < end.getTime()) {
    const nextMonth = new Date(
      Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1),
    );
    const sliceEnd = nextMonth.getTime() < end.getTime() ? nextMonth : end;
    slices.push({
      label: formatSliceLabel(cursor, sliceEnd),
      start: cursor,
      end: sliceEnd,
    });
    cursor = sliceEnd;
  }
  return slices;
}

/** PayPal / legacy rows mix "completed", "Active", "Cancelled". Only completed is cash. */
export function isCompletedPaymentStatus(status: string | null | undefined): boolean {
  return (status ?? "").trim().toLowerCase() === "completed";
}

export function asNumber(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && value !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }
  if (typeof value === "object" && value !== null && "toNumber" in value) {
    const n = (value as { toNumber: () => number }).toNumber();
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}
