/**
 * Close the support tickets stuck in a mail loop.
 *
 * Dry run by default: prints what it would close. Pass --apply to close them.
 * Only sets status = 'closed' (and turns AI handling off). Nothing is deleted.
 * Do NOT run --apply against production until Maida says go.
 *
 * A ticket is closed when it isn't already closed and either:
 *   - its requester is a robot or one of our own addresses (same rules as the
 *     inbound loop guard in src/lib/support-loop-guard.ts), or
 *   - it has more than 500 messages.
 *
 * Usage:
 *   npx tsx scripts/close-support-loops.ts            # dry run
 *   npx tsx scripts/close-support-loops.ts --apply    # close them
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { robotOrOwnAddressReason } from "../src/lib/support-loop-guard";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const MAX_MESSAGES = 500;

async function main() {
  const counts = await prisma.$queryRaw<{ ticket_id: number; n: bigint }[]>`
    SELECT ticket_id, COUNT(*) AS n FROM support_ticket_messages GROUP BY ticket_id`;
  const messageCount = new Map(counts.map((r) => [Number(r.ticket_id), Number(r.n)]));

  const tickets = await prisma.support_tickets.findMany({
    where: { status: { not: "closed" } },
    select: { id: true, public_id: true, requester_email: true, status: true, site: true },
  });

  const toClose: {
    id: number;
    ticket: string;
    requester: string;
    status: string;
    messages: number;
    why: string;
  }[] = [];

  for (const t of tickets) {
    const messages = messageCount.get(t.id) ?? 0;
    // Missing/garbled requester addresses are left alone; only robots and our own mail close.
    const robot = t.requester_email ? robotOrOwnAddressReason(t.requester_email) : null;
    const why = [
      robot && robot !== "invalid_address" ? robot : null,
      messages > MAX_MESSAGES ? `${messages} messages` : null,
    ]
      .filter(Boolean)
      .join(", ");
    if (why) {
      toClose.push({
        id: t.id,
        ticket: t.public_id,
        requester: t.requester_email ?? "",
        status: t.status,
        messages,
        why,
      });
    }
  }

  toClose.sort((a, b) => b.messages - a.messages);
  console.table(toClose.map((t) => ({ ticket: t.ticket, requester: t.requester, status: t.status, messages: t.messages, why: t.why })));
  console.log(
    `${toClose.length} of ${tickets.length} open tickets ${APPLY ? "will be closed" : "would be closed (dry run; pass --apply to close)"}.`
  );

  if (!APPLY || toClose.length === 0) return;

  const res = await prisma.support_tickets.updateMany({
    where: { id: { in: toClose.map((t) => t.id) }, status: { not: "closed" } },
    data: { status: "closed", ai_handling: false },
  });
  console.log(`Closed ${res.count} tickets.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
