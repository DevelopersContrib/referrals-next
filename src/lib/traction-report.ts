import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { computeActiveMrr } from "@/lib/mrr";
import { getExcludedMemberIds } from "@/lib/platform-admin";
import {
  asNumber,
  lastMonthsRange,
  monthSlices,
  type TractionWindow,
} from "@/lib/traction-windows";

const NON_VNOC = Prisma.sql`(mu.in_vnoc = 0 OR mu.in_vnoc IS NULL) AND mu.vnoc_id IS NULL`;
const IS_VNOC = Prisma.sql`(mu.in_vnoc = 1 OR mu.vnoc_id IS NOT NULL)`;
const NOT_SAMPLE = Prisma.sql`(c.is_sample = 0 OR c.is_sample IS NULL)`;
const PAY_COMPLETED = Prisma.sql`LOWER(mp.status) = 'completed'`;

type ExcludeColumn = "m.id" | "mu.member_id" | "c.member_id" | "mp.member_id";

function sqlNotIn(column: ExcludeColumn, ids: number[]): Prisma.Sql {
  if (!ids.length) return Prisma.empty;
  const list = Prisma.join(ids);
  switch (column) {
    case "m.id":
      return Prisma.sql`AND m.id NOT IN (${list})`;
    case "mu.member_id":
      return Prisma.sql`AND mu.member_id NOT IN (${list})`;
    case "c.member_id":
      return Prisma.sql`AND c.member_id NOT IN (${list})`;
    case "mp.member_id":
      return Prisma.sql`AND mp.member_id NOT IN (${list})`;
  }
}

function isoDay(d: Date | string): string {
  const s = d instanceof Date ? d.toISOString() : String(d);
  return s.slice(0, 10);
}

export type TractionCounts = {
  members: number;
  verified: number;
  brands: number;
  campaigns: number;
  publicCampaigns: number;
  allParticipants: number;
  allParticipantEmails: number;
  customerParticipants: number;
  customerEmails: number;
  referred: number;
  shares: number;
  clicks: number;
  rewards: number;
  payCompleted: number;
  payAmount: number;
};

export type TractionSlice = TractionCounts & {
  label: string;
  start: string;
  end: string;
};

export type TractionFunnel = {
  signedUp: number;
  loggedIn: number;
  verified: number;
  withBrand: number;
  withCampaign: number;
  paidCompleted: number;
};

export type TractionReport = {
  since: string;
  until: string;
  months: number;
  excludedMembers: number;
  mrr: number;
  totals: TractionCounts;
  slices: TractionSlice[];
  weekly: { weekStart: string; members: number; verified: number }[];
  funnel: TractionFunnel;
  signupSource: { source: string; n: number }[];
  customerCampaigns: {
    name: string;
    domain: string | null;
    owner: string;
    n: number;
    emails: number;
  }[];
  inventoryCampaigns: { domain: string | null; owner: string; n: number }[];
  payments: {
    at: string;
    email: string;
    amount: number;
    status: string;
  }[];
  uniqueBrandCreators: number;
  vnocBrandsAdded: number;
};

function countsFrom(row: Record<string, unknown> | undefined): TractionCounts {
  const r = row ?? {};
  return {
    members: asNumber(r.members),
    verified: asNumber(r.verified),
    brands: asNumber(r.brands),
    campaigns: asNumber(r.campaigns),
    publicCampaigns: asNumber(r.public_campaigns),
    allParticipants: asNumber(r.all_participants),
    allParticipantEmails: asNumber(r.all_emails),
    customerParticipants: asNumber(r.customer_participants),
    customerEmails: asNumber(r.customer_emails),
    referred: asNumber(r.referred),
    shares: asNumber(r.shares),
    clicks: asNumber(r.clicks),
    rewards: asNumber(r.rewards),
    payCompleted: asNumber(r.pay_completed),
    payAmount: asNumber(r.pay_amount),
  };
}

function windowMetricsSql(opts: {
  start: Prisma.Sql;
  end: Prisma.Sql;
  exclMember: Prisma.Sql;
  exclUrl: Prisma.Sql;
  exclCamp: Prisma.Sql;
  exclPay: Prisma.Sql;
}): Prisma.Sql {
  const { start, end, exclMember, exclUrl, exclCamp, exclPay } = opts;
  return Prisma.sql`
    (SELECT COUNT(*) FROM members m
      WHERE m.date_signedup >= ${start} AND m.date_signedup < ${end} ${exclMember}) AS members,
    (SELECT COUNT(*) FROM members m
      WHERE m.date_signedup >= ${start} AND m.date_signedup < ${end} ${exclMember}
        AND m.is_verified = 1) AS verified,
    (SELECT COUNT(*) FROM member_urls mu
      WHERE mu.date_added >= ${start} AND mu.date_added < ${end} ${exclUrl}
        AND ${NON_VNOC}) AS brands,
    (SELECT COUNT(*) FROM member_campaigns c
      WHERE c.date_added >= ${start} AND c.date_added < ${end} ${exclCamp}
        AND ${NOT_SAMPLE}) AS campaigns,
    (SELECT COUNT(*) FROM member_campaigns c
      WHERE c.date_added >= ${start} AND c.date_added < ${end} ${exclCamp}
        AND ${NOT_SAMPLE} AND c.publish = 'public') AS public_campaigns,
    (SELECT COUNT(*) FROM campaign_participants p
      WHERE p.date_signedup >= ${start} AND p.date_signedup < ${end}) AS all_participants,
    (SELECT COUNT(DISTINCT p.email) FROM campaign_participants p
      WHERE p.date_signedup >= ${start} AND p.date_signedup < ${end}) AS all_emails,
    (SELECT COUNT(*) FROM campaign_participants p
      JOIN member_campaigns c ON c.id = p.campaign_id
      WHERE p.date_signedup >= ${start} AND p.date_signedup < ${end} ${exclCamp}) AS customer_participants,
    (SELECT COUNT(DISTINCT p.email) FROM campaign_participants p
      JOIN member_campaigns c ON c.id = p.campaign_id
      WHERE p.date_signedup >= ${start} AND p.date_signedup < ${end} ${exclCamp}) AS customer_emails,
    (SELECT COUNT(*) FROM campaign_participants p
      JOIN member_campaigns c ON c.id = p.campaign_id
      WHERE p.date_signedup >= ${start} AND p.date_signedup < ${end} ${exclCamp}
        AND p.invited_by IS NOT NULL AND p.invited_by > 0) AS referred,
    (SELECT COUNT(*) FROM participants_share s
      WHERE s.date_shared >= ${start} AND s.date_shared < ${end}) AS shares,
    (SELECT COALESCE(SUM(s.clicks), 0) FROM participants_share s
      WHERE s.date_shared >= ${start} AND s.date_shared < ${end}) AS clicks,
    (SELECT COUNT(*) FROM participants_rewards r
      WHERE r.date_sent >= ${start} AND r.date_sent < ${end}) AS rewards,
    (SELECT COUNT(*) FROM member_payment mp
      WHERE mp.datetime_created >= ${start} AND mp.datetime_created < ${end}
        ${exclPay} AND ${PAY_COMPLETED}) AS pay_completed,
    (SELECT COALESCE(SUM(mp.amount), 0) FROM member_payment mp
      WHERE mp.datetime_created >= ${start} AND mp.datetime_created < ${end}
        ${exclPay} AND ${PAY_COMPLETED}) AS pay_amount
  `;
}

async function queryWindowCounts(
  start: Date,
  end: Date,
  exclude: number[],
): Promise<TractionCounts> {
  const exclMember = sqlNotIn("m.id", exclude);
  const exclUrl = sqlNotIn("mu.member_id", exclude);
  const exclCamp = sqlNotIn("c.member_id", exclude);
  const exclPay = sqlNotIn("mp.member_id", exclude);
  const rows = await prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
    SELECT ${windowMetricsSql({
      start: Prisma.sql`${start}`,
      end: Prisma.sql`${end}`,
      exclMember,
      exclUrl,
      exclCamp,
      exclPay,
    })}
  `);
  return countsFrom(rows[0]);
}

async function querySlices(
  slices: TractionWindow[],
  exclude: number[],
): Promise<TractionSlice[]> {
  const rows = await Promise.all(
    slices.map(async (slice) => {
      const counts = await queryWindowCounts(slice.start, slice.end, exclude);
      return {
        label: slice.label,
        start: slice.start.toISOString(),
        end: slice.end.toISOString(),
        ...counts,
      };
    }),
  );
  return rows;
}

export async function getTractionReport(opts?: {
  now?: Date;
  months?: number;
}): Promise<TractionReport> {
  const months = opts?.months && opts.months > 0 ? Math.min(opts.months, 12) : 2;
  const now = opts?.now ?? new Date();
  const { since, until } = lastMonthsRange(now, months);
  const slices = monthSlices(since, until);
  const exclude = await getExcludedMemberIds();

  const [
    mrr,
    totals,
    sliceRows,
    weeklyRows,
    funnelRows,
    sourceRows,
    customerTop,
    inventoryTop,
    paymentRows,
    brandCreatorRows,
    vnocBrandRows,
  ] = await Promise.all([
    computeActiveMrr({ excludeMemberIds: exclude }),
    queryWindowCounts(since, until, exclude),
    querySlices(slices, exclude),
    prisma.$queryRaw<{ week_start: Date; members: bigint; verified: bigint }[]>`
      SELECT MIN(DATE(m.date_signedup)) AS week_start,
             COUNT(*) AS members,
             SUM(CASE WHEN m.is_verified = 1 THEN 1 ELSE 0 END) AS verified
      FROM members m
      WHERE m.date_signedup >= ${since} AND m.date_signedup < ${until}
        ${sqlNotIn("m.id", exclude)}
      GROUP BY YEARWEEK(m.date_signedup, 3)
      ORDER BY week_start`,
    prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT
        (SELECT COUNT(*) FROM members m
          WHERE m.date_signedup >= ${since} AND m.date_signedup < ${until}
            ${sqlNotIn("m.id", exclude)}) AS signed_up,
        (SELECT COUNT(*) FROM members m
          WHERE m.date_signedup >= ${since} AND m.date_signedup < ${until}
            ${sqlNotIn("m.id", exclude)} AND m.num_of_logins > 0) AS logged_in,
        (SELECT COUNT(*) FROM members m
          WHERE m.date_signedup >= ${since} AND m.date_signedup < ${until}
            ${sqlNotIn("m.id", exclude)} AND m.is_verified = 1) AS verified,
        (SELECT COUNT(DISTINCT mu.member_id) FROM member_urls mu
          JOIN members m ON m.id = mu.member_id
          WHERE m.date_signedup >= ${since} AND m.date_signedup < ${until}
            ${sqlNotIn("m.id", exclude)} AND ${NON_VNOC}) AS with_brand,
        (SELECT COUNT(DISTINCT c.member_id) FROM member_campaigns c
          JOIN members m ON m.id = c.member_id
          WHERE m.date_signedup >= ${since} AND m.date_signedup < ${until}
            ${sqlNotIn("m.id", exclude)} AND ${NOT_SAMPLE}) AS with_campaign,
        (SELECT COUNT(DISTINCT mp.member_id) FROM member_payment mp
          JOIN members m ON m.id = mp.member_id
          WHERE m.date_signedup >= ${since} AND m.date_signedup < ${until}
            ${sqlNotIn("m.id", exclude)}
            AND mp.datetime_created >= ${since} AND mp.datetime_created < ${until}
            AND ${PAY_COMPLETED}) AS paid_completed
    `,
    prisma.$queryRaw<{ source: string; n: bigint }[]>`
      SELECT COALESCE(NULLIF(m.signedup_social, ''), 'email') AS source, COUNT(*) AS n
      FROM members m
      WHERE m.date_signedup >= ${since} AND m.date_signedup < ${until}
        ${sqlNotIn("m.id", exclude)}
      GROUP BY source
      ORDER BY n DESC`,
    prisma.$queryRaw<
      {
        name: string;
        domain: string | null;
        owner: string;
        n: bigint;
        emails: bigint;
      }[]
    >`
      SELECT c.name, mu.domain, m.email AS owner, COUNT(*) AS n,
             COUNT(DISTINCT p.email) AS emails
      FROM campaign_participants p
      JOIN member_campaigns c ON c.id = p.campaign_id
      JOIN members m ON m.id = c.member_id
      LEFT JOIN member_urls mu ON mu.id = c.url_id
      WHERE p.date_signedup >= ${since} AND p.date_signedup < ${until}
        ${sqlNotIn("c.member_id", exclude)}
      GROUP BY c.id, c.name, mu.domain, m.email
      ORDER BY n DESC
      LIMIT 8`,
    prisma.$queryRaw<{ domain: string | null; owner: string; n: bigint }[]>`
      SELECT mu.domain, m.email AS owner, COUNT(*) AS n
      FROM campaign_participants p
      JOIN member_campaigns c ON c.id = p.campaign_id
      JOIN members m ON m.id = c.member_id
      LEFT JOIN member_urls mu ON mu.id = c.url_id
      WHERE p.date_signedup >= ${since} AND p.date_signedup < ${until}
        AND (
          ${exclude.length ? Prisma.sql`c.member_id IN (${Prisma.join(exclude)})` : Prisma.sql`1=0`}
          OR ${IS_VNOC}
        )
      GROUP BY mu.domain, m.email
      ORDER BY n DESC
      LIMIT 8`,
    prisma.$queryRaw<
      { datetime_created: Date; email: string; amount: number | null; status: string | null }[]
    >`
      SELECT mp.datetime_created, m.email, mp.amount, mp.status
      FROM member_payment mp
      JOIN members m ON m.id = mp.member_id
      WHERE mp.datetime_created >= ${since} AND mp.datetime_created < ${until}
        ${sqlNotIn("mp.member_id", exclude)}
      ORDER BY mp.datetime_created DESC
      LIMIT 20`,
    prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(DISTINCT mu.member_id) AS n
      FROM member_urls mu
      WHERE mu.date_added >= ${since} AND mu.date_added < ${until}
        ${sqlNotIn("mu.member_id", exclude)} AND ${NON_VNOC}`,
    prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n
      FROM member_urls mu
      WHERE mu.date_added >= ${since} AND mu.date_added < ${until}
        ${sqlNotIn("mu.member_id", exclude)} AND ${IS_VNOC}`,
  ]);

  const funnelRow = funnelRows[0] ?? {};
  return {
    since: since.toISOString(),
    until: until.toISOString(),
    months,
    excludedMembers: exclude.length,
    mrr,
    totals,
    slices: sliceRows,
    weekly: weeklyRows.map((w) => ({
      weekStart: isoDay(w.week_start),
      members: asNumber(w.members),
      verified: asNumber(w.verified),
    })),
    funnel: {
      signedUp: asNumber(funnelRow.signed_up),
      loggedIn: asNumber(funnelRow.logged_in),
      verified: asNumber(funnelRow.verified),
      withBrand: asNumber(funnelRow.with_brand),
      withCampaign: asNumber(funnelRow.with_campaign),
      paidCompleted: asNumber(funnelRow.paid_completed),
    },
    signupSource: sourceRows.map((r) => ({
      source: r.source,
      n: asNumber(r.n),
    })),
    customerCampaigns: customerTop.map((r) => ({
      name: r.name,
      domain: r.domain,
      owner: r.owner,
      n: asNumber(r.n),
      emails: asNumber(r.emails),
    })),
    inventoryCampaigns: inventoryTop.map((r) => ({
      domain: r.domain,
      owner: r.owner,
      n: asNumber(r.n),
    })),
    payments: paymentRows.map((r) => ({
      at:
        r.datetime_created instanceof Date
          ? r.datetime_created.toISOString()
          : String(r.datetime_created ?? ""),
      email: r.email,
      amount: asNumber(r.amount),
      status: r.status ?? "",
    })),
    uniqueBrandCreators: asNumber(brandCreatorRows[0]?.n),
    vnocBrandsAdded: asNumber(vnocBrandRows[0]?.n),
  };
}

export function funnelPct(part: number, whole: number): string {
  if (!whole) return "–";
  const pct = (part / whole) * 100;
  if (pct > 0 && pct < 0.1) return "<0.1%";
  return `${pct >= 10 ? pct.toFixed(0) : pct.toFixed(1)}%`;
}
