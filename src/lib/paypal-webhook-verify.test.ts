import { describe, expect, it } from "vitest";
import {
  buildVerifyWebhookSignatureBody,
  paypalLastPaymentSyncId,
  shouldApplyPaypalLastPayment,
  webhookIdsFromEnv,
} from "./paypal-webhook-verify";

const headers = {
  authAlgo: "SHA256withRSA",
  certUrl: "https://api.paypal.com/v1/notifications/certs/CERT-X",
  transmissionId: "tid-1",
  transmissionSig: "sig==",
  transmissionTime: "2026-11-18T13:17:28Z",
};

describe("buildVerifyWebhookSignatureBody", () => {
  it("embeds the original event JSON without re-serializing it", () => {
    const raw =
      '{"id":"WH-1","event_type":"PAYMENT.SALE.COMPLETED","resource":{"amount":{"total":"9.00"}}}';
    const body = buildVerifyWebhookSignatureBody(headers, "WHID-1", raw);
    const parsed = JSON.parse(body) as {
      webhook_id: string;
      webhook_event: { event_type: string };
    };
    expect(parsed.webhook_id).toBe("WHID-1");
    expect(parsed.webhook_event.event_type).toBe("PAYMENT.SALE.COMPLETED");
    expect(body).toContain(raw);
    expect(body.indexOf(raw)).toBeGreaterThan(0);
  });

  it("keeps key order and number formatting from the raw event", () => {
    const raw = '{"b":1,"a":2.0,"n":9.00}';
    const body = buildVerifyWebhookSignatureBody(headers, "id", raw);
    expect(body).toContain('"webhook_event":{"b":1,"a":2.0,"n":9.00}');
  });
});

describe("webhookIdsFromEnv", () => {
  it("reads PAYPAL_WEBHOOK_ID and extra PAYPAL_WEBHOOK_IDS without dupes", () => {
    expect(
      webhookIdsFromEnv({
        PAYPAL_WEBHOOK_ID: "AAA",
        PAYPAL_WEBHOOK_IDS: "BBB, AAA, CCC",
      }),
    ).toEqual(["AAA", "BBB", "CCC"]);
  });

  it("returns empty when nothing is set", () => {
    expect(webhookIdsFromEnv({})).toEqual([]);
  });
});

describe("shouldApplyPaypalLastPayment", () => {
  const activatedAt = new Date("2026-10-18T10:26:25.000Z");

  it("skips the first checkout charge", () => {
    expect(
      shouldApplyPaypalLastPayment({
        activatedAt,
        lastPaymentAt: new Date("2026-10-18T10:26:38.000Z"),
        alreadyLogged: false,
      }),
    ).toBe(false);
  });

  it("applies a renewal a month later", () => {
    expect(
      shouldApplyPaypalLastPayment({
        activatedAt,
        lastPaymentAt: new Date("2026-11-18T13:17:28.000Z"),
        alreadyLogged: false,
      }),
    ).toBe(true);
  });

  it("is idempotent when that last payment is already logged", () => {
    expect(
      shouldApplyPaypalLastPayment({
        activatedAt,
        lastPaymentAt: new Date("2026-11-18T13:17:28.000Z"),
        alreadyLogged: true,
      }),
    ).toBe(false);
  });
});

describe("paypalLastPaymentSyncId", () => {
  it("is stable for the same agreement and time", () => {
    const t = new Date("2026-11-18T13:17:28.000Z");
    expect(paypalLastPaymentSyncId("I-ABC", t)).toBe(
      "paypal-last:I-ABC:2026-11-18T13:17:28.000Z",
    );
  });
});
