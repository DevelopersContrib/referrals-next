import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import type { IntegrationEvent } from "@/lib/integrations/base";
import { isMissingTable } from "@/lib/sale-goal";

/**
 * Outgoing webhooks: signed, and sent again when the receiver is down.
 *
 * Signature: `X-Referrals-Signature: t=<unix seconds>,v1=<hex>` where hex is
 * HMAC-SHA256 of "<t>.<raw body>" with the webhook's secret.
 */

const TIMEOUT_MS = 10_000;
const MINUTE = 60_000;
/** Wait before try 2, 3, ... After the last one we stop. */
export const RETRY_DELAYS_MS = [5, 30, 120, 480, 1440].map((m) => m * MINUTE);
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
const RETRY_BATCH = 50;
/** How long a delivery we gave up on is kept. It holds a participant's details. */
const KEEP_FAILED_MS = 30 * 24 * 60 * MINUTE;

/**
 * Each webhook has its own secret, derived from a server key, so there is
 * nothing extra to store. Null when the server has no private key set.
 */
export function webhookSecret(webhook: { id: number; member_id: number }): string | null {
  const key =
    process.env.WEBHOOK_SIGNING_KEY || process.env.WIDGET_ENCRYPTION_KEY || process.env.AUTH_SECRET;
  if (!key) return null;
  const mac = crypto
    .createHmac("sha256", key)
    .update(`webhook-secret:${webhook.member_id}:${webhook.id}`)
    .digest("hex");
  return `whsec_${mac}`;
}

export function signWebhook(secret: string, body: string, timestamp: number): string {
  const mac = crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${mac}`;
}

/** Null when it's a web address we can call, otherwise what's wrong with it. */
export function webhookUrlProblem(link: unknown): string | null {
  if (typeof link !== "string" || !link) return "Webhook URL (link) is required";
  if (link.length > 255) return "Webhook URL can be at most 255 characters";
  try {
    const { protocol, hostname } = new URL(link);
    const isPrivate =
      process.env.NODE_ENV === "production" &&
      /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i.test(hostname);
    if ((protocol === "https:" || protocol === "http:") && !isPrivate) return null;
  } catch {
    // Not a URL at all.
  }
  return "Invalid webhook URL";
}

type Webhook = { id: number; member_id: number; link: string };

/** One call to the receiver. Any 2xx answer counts as received. */
export async function postWebhook(
  webhook: Webhook,
  call: { eventId: string; type: string; body: string; attempt: number },
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const secret = webhookSecret(webhook);
  try {
    const res = await fetch(webhook.link, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Referrals.com-Webhooks/1.0",
        "X-Referrals-Event": call.type,
        "X-Referrals-Event-Id": call.eventId,
        "X-Referrals-Attempt": String(call.attempt),
        ...(secret
          ? {
              "X-Referrals-Signature": signWebhook(
                secret,
                call.body,
                Math.floor(Date.now() / 1000),
              ),
            }
          : {}),
      },
      body: call.body,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok
      ? { ok: true, status: res.status }
      : { ok: false, status: res.status, error: `Answered ${res.status}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Request failed" };
  }
}

/** Send one event to every webhook at once; failed ones are saved for a retry. */
export async function sendEvent(webhooks: Webhook[], event: IntegrationEvent) {
  const eventId = `evt_${crypto.randomBytes(12).toString("hex")}`;
  const body = JSON.stringify({ id: eventId, ...event });
  let sent = 0;
  let failed = 0;
  await Promise.all(
    webhooks.map(async (webhook) => {
      const result = await postWebhook(webhook, { eventId, type: event.type, body, attempt: 1 });
      if (result.ok) {
        sent++;
        return;
      }
      failed++;
      console.error(`[webhooks] ${webhook.id} ${eventId} failed: ${result.error}`);
      try {
        await prisma.webhook_deliveries.create({
          data: {
            webhook_id: webhook.id,
            member_id: webhook.member_id,
            event_id: eventId,
            event_type: event.type,
            payload: body,
            attempts: 1,
            next_attempt_at: new Date(Date.now() + RETRY_DELAYS_MS[0]),
            last_error: result.error?.slice(0, 255) ?? null,
          },
        });
      } catch (error) {
        console.error(`[webhooks] couldn't save ${eventId} for a retry:`, error);
      }
    }),
  );
  return { eventId, sent, failed };
}

/** Send what's due again. Run by /api/cron/webhook-retries. */
export async function retryDueWebhooks(now = new Date()) {
  const totals = { delivered: 0, waiting: 0, gaveUp: 0, dropped: 0 };
  let due;
  try {
    due = await prisma.webhook_deliveries.findMany({
      where: { status: "pending", next_attempt_at: { lte: now } },
      orderBy: { next_attempt_at: "asc" },
      take: RETRY_BATCH,
    });
  } catch (error) {
    if (isMissingTable(error)) return totals;
    throw error;
  }

  const hooks = new Map(
    (due.length > 0
      ? await prisma.member_zapier.findMany({
          where: { id: { in: [...new Set(due.map((d) => d.webhook_id))] } },
          select: { id: true, member_id: true, link: true },
        })
      : []
    ).map((h) => [h.id, h]),
  );

  const queue = [...due];
  async function worker() {
    for (let d = queue.shift(); d; d = queue.shift()) {
      const hook = hooks.get(d.webhook_id);
      if (!hook || hook.member_id !== d.member_id) {
        await prisma.webhook_deliveries.deleteMany({ where: { id: d.id } });
        totals.dropped++;
        continue;
      }

      const attempt = d.attempts + 1;
      const delay = RETRY_DELAYS_MS[attempt - 1];
      // Take it before sending, so an overlapping run can't send it as well.
      const mine = await prisma.webhook_deliveries.updateMany({
        where: { id: d.id, status: "pending", attempts: d.attempts },
        data: {
          attempts: attempt,
          next_attempt_at: new Date(now.getTime() + (delay ?? 0)),
          ...(delay === undefined ? { status: "failed" } : {}),
        },
      });
      if (mine.count !== 1) continue;

      const result = await postWebhook(hook, {
        eventId: d.event_id,
        type: d.event_type,
        body: d.payload,
        attempt,
      });
      if (result.ok) {
        await prisma.webhook_deliveries.deleteMany({ where: { id: d.id } });
        totals.delivered++;
      } else {
        await prisma.webhook_deliveries.updateMany({
          where: { id: d.id },
          data: { last_error: result.error?.slice(0, 255) ?? null },
        });
        if (delay === undefined) totals.gaveUp++;
        else totals.waiting++;
      }
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));

  await prisma.webhook_deliveries.deleteMany({
    where: { status: "failed", next_attempt_at: { lt: new Date(now.getTime() - KEEP_FAILED_MS) } },
  });
  return totals;
}
