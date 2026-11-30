/**
 * PayPal signs the exact bytes they POST. Re-serializing a parsed event
 * (key order, number formatting) makes verify-webhook-signature return FAILURE
 * for SALE.COMPLETED / ACTIVATED even when PAYPAL_WEBHOOK_ID is right.
 *
 * The verify request must embed the original JSON object, not JSON.parse output.
 */

export type VerifyWebhookHeaders = {
  authAlgo: string;
  certUrl: string;
  transmissionId: string;
  transmissionSig: string;
  transmissionTime: string;
};

/**
 * Build the verify-webhook-signature JSON body with `webhook_event` spliced
 * in as the original payload, not a re-stringified object.
 */
export function buildVerifyWebhookSignatureBody(
  headers: VerifyWebhookHeaders,
  webhookId: string,
  rawEventJson: string,
): string {
  const raw = rawEventJson.trim();
  if (!raw.startsWith("{") && !raw.startsWith("[")) {
    throw new Error("PayPal webhook event is not JSON");
  }
  const envelope = JSON.stringify({
    auth_algo: headers.authAlgo,
    cert_url: headers.certUrl,
    transmission_id: headers.transmissionId,
    transmission_sig: headers.transmissionSig,
    transmission_time: headers.transmissionTime,
    webhook_id: webhookId,
  });
  return `${envelope.slice(0, -1)},"webhook_event":${raw}}`;
}

/** PAYPAL_WEBHOOK_ID plus optional comma/space-separated PAYPAL_WEBHOOK_IDS. */
export function webhookIdsFromEnv(
  env: Record<string, string | undefined> = process.env as Record<
    string,
    string | undefined
  >,
): string[] {
  const raw = [env.PAYPAL_WEBHOOK_ID, env.PAYPAL_WEBHOOK_IDS]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join(",");
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const part of raw.split(/[,\s]+/)) {
    const id = part.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * A last_payment on the subscription is the first checkout charge if it
 * landed within two days of activation — that period was already granted.
 * Later last_payment times are renewals the webhook may have dropped.
 */
export function shouldApplyPaypalLastPayment(opts: {
  activatedAt: Date;
  lastPaymentAt: Date;
  alreadyLogged: boolean;
}): boolean {
  if (opts.alreadyLogged) return false;
  const deltaMs = opts.lastPaymentAt.getTime() - opts.activatedAt.getTime();
  if (deltaMs < 2 * 86_400_000) return false;
  return true;
}

export function paypalLastPaymentSyncId(
  agreementId: string,
  lastPaymentAt: Date,
): string {
  return `paypal-last:${agreementId}:${lastPaymentAt.toISOString()}`;
}
