import { describe, it, expect, vi, beforeEach } from "vitest";

/** In-memory stand-in for the two tables the outbound guard and notify code touch. */
const db = vi.hoisted(() => {
  type Msg = { ticket_id: number; author_type: string; is_internal: boolean; body: string; created_at: Date };
  const state = { messages: [] as Msg[] };
  const ticket = {
    id: 7,
    public_id: "RF-7",
    subject: "Help with my campaign",
    requester_email: "jane.doe@gmail.com",
    requester_name: "Jane",
    messages: [],
  };
  const prisma = {
    support_ticket_messages: {
      findMany: async ({ where }: { where: { ticket_id: number; created_at: { gte: Date }; body: { startsWith: string } } }) =>
        state.messages
          .filter(
            (m) =>
              m.ticket_id === where.ticket_id &&
              m.author_type === "system" &&
              m.is_internal &&
              m.body.startsWith(where.body.startsWith) &&
              m.created_at >= where.created_at.gte
          )
          .map((m) => ({ created_at: m.created_at })),
      create: async ({ data }: { data: Omit<Msg, "created_at"> }) => {
        state.messages.push({ ...data, created_at: new Date() });
        return data;
      },
    },
    support_tickets: {
      updateMany: vi.fn(async () => ({ count: 1 })),
      findUnique: async () => ticket,
    },
  };
  return { state, prisma };
});

const sendAppEmail = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("@/lib/prisma", () => ({ prisma: db.prisma }));
vi.mock("@/lib/mail-send", () => ({
  sendAppEmail,
  emailConfigured: () => true,
  rfDefaultFromEmail: () => "support@referrals.com",
}));

const { sendTicketEmail, outboundCapReason, OUTBOUND_PER_HOUR } = await import("./support-outbound");
const { notifySupportCustomerReply } = await import("./support-ticket-notify");

const mail = (to = "jane.doe@gmail.com") => ({
  from: "support@referrals.com",
  to,
  subject: "Re: [RF-7] Help",
  text: "hi",
});

beforeEach(() => {
  db.state.messages.length = 0;
  sendAppEmail.mockClear();
  db.prisma.support_tickets.updateMany.mockClear();
  vi.unstubAllEnvs();
});

describe("per-ticket outbound cap", () => {
  it("stops the 4th automatic email within an hour and hands the ticket to a human", async () => {
    expect(OUTBOUND_PER_HOUR).toBe(3);
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await sendTicketEmail(7, "ai_reply", mail()));
    expect(results).toEqual([true, true, true, false]);
    expect(sendAppEmail).toHaveBeenCalledTimes(3);
    expect(db.prisma.support_tickets.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "waiting_on_staff", ai_handling: false }),
      })
    );
  });

  it("caps at 10 a day even when spread out", () => {
    const now = new Date("2026-11-16T12:00:00Z");
    const spread = Array.from({ length: 10 }, (_, i) => new Date(now.getTime() - (i + 2) * 3600_000));
    expect(outboundCapReason(spread, now)).toBe("day");
    expect(outboundCapReason(spread.slice(0, 9), now)).toBeNull();
  });

  it("never sends to our own or robot addresses", async () => {
    expect(await sendTicketEmail(7, "autoresponder", mail("support@referrals.com"))).toBe(false);
    expect(await sendTicketEmail(7, "autoresponder", mail("mailer-daemon@amazonses.com"))).toBe(false);
    expect(sendAppEmail).not.toHaveBeenCalled();
  });
});

describe("notifySupportCustomerReply", () => {
  it("never sends to rfDefaultFromEmail()", async () => {
    // Unset: skipped, no fallback to the support inbox.
    vi.stubEnv("SUPPORT_STAFF_NOTIFY_EMAIL", "");
    await notifySupportCustomerReply(7);
    // Pointed at the routed support inbox: still skipped.
    vi.stubEnv("SUPPORT_STAFF_NOTIFY_EMAIL", "support@referrals.com");
    await notifySupportCustomerReply(7);
    expect(sendAppEmail).not.toHaveBeenCalled();

    // admin@referrals.com (the chosen staff inbox): sent there, only as a staff alert.
    vi.stubEnv("SUPPORT_STAFF_NOTIFY_EMAIL", "admin@referrals.com");
    await notifySupportCustomerReply(7);
    expect(sendAppEmail).toHaveBeenCalledTimes(1);
    expect((sendAppEmail.mock.calls[0] as unknown as [{ to: string }])[0].to).toBe("admin@referrals.com");
    expect(await sendTicketEmail(7, "autoresponder", mail("admin@referrals.com"))).toBe(false);
    sendAppEmail.mockClear();
    db.state.messages.length = 0;

    // A human inbox: sent there.
    vi.stubEnv("SUPPORT_STAFF_NOTIFY_EMAIL", "staff.person@gmail.com");
    await notifySupportCustomerReply(7);
    expect(sendAppEmail).toHaveBeenCalledTimes(1);
    for (const [args] of sendAppEmail.mock.calls as unknown as [{ to: string }][]) {
      expect(args.to).not.toBe("support@referrals.com");
      expect(args.to).toBe("staff.person@gmail.com");
    }
  });
});
