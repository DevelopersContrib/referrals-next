import { ApiError, Client, Environment, OrdersController, LogLevel } from "@paypal/paypal-server-sdk";
import {
  buildVerifyWebhookSignatureBody,
  webhookIdsFromEnv,
} from "@/lib/paypal-webhook-verify";

const client = new Client({
  clientCredentialsAuthCredentials: {
    oAuthClientId: process.env.PAYPAL_CLIENT_ID!,
    oAuthClientSecret: process.env.PAYPAL_CLIENT_SECRET!,
  },
  environment:
    process.env.PAYPAL_MODE === "live"
      ? Environment.Production
      : Environment.Sandbox,
  logging: {
    logLevel: LogLevel.Info,
    logRequest: { logBody: true },
    logResponse: { logHeaders: true },
  },
});

const ordersController = new OrdersController(client);

export { client, ordersController, ApiError };

export async function createSubscriptionPlan(planName: string, amount: string, interval: "MONTH" | "YEAR" = "MONTH") {
  // PayPal Subscriptions API - create billing plan
  const response = await paypalFetch(
    "create_plan", "/v1/billing/plans",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${await getAccessToken()}`,
      },
      body: JSON.stringify({
        product_id: await getOrCreateProduct(),
        name: planName,
        billing_cycles: [
          {
            frequency: { interval_unit: interval, interval_count: 1 },
            tenure_type: "REGULAR",
            sequence: 1,
            total_cycles: 0,
            pricing_scheme: {
              fixed_price: { value: amount, currency_code: "USD" },
            },
          },
        ],
        payment_preferences: {
          auto_bill_outstanding: true,
          payment_failure_threshold: 3,
        },
      }),
    }
  );

  return response.json();
}

export async function createSubscription(
  planId: string,
  returnUrl: string,
  cancelUrl: string,
  customId?: string
) {
  const response = await paypalFetch(
    "create_subscription", "/v1/billing/subscriptions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${await getAccessToken()}`,
      },
      body: JSON.stringify({
        plan_id: planId,
        ...(customId ? { custom_id: customId } : {}),
        application_context: {
          brand_name: "Referrals.com",
          return_url: returnUrl,
          cancel_url: cancelUrl,
          user_action: "SUBSCRIBE_NOW",
        },
      }),
    }
  );

  return response.json();
}

export async function cancelSubscription(subscriptionId: string, reason: string = "Customer requested cancellation") {
  const response = await paypalFetch(
    "cancel_subscription", `/v1/billing/subscriptions/${subscriptionId}/cancel`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${await getAccessToken()}`,
      },
      body: JSON.stringify({ reason }),
    }
  );

  if (response.status === 204) return { success: true };
  return response.json();
}

export async function getSubscription(subscriptionId: string) {
  const response = await paypalFetch(
    "get_subscription", `/v1/billing/subscriptions/${subscriptionId}`,
    {
      headers: {
        Authorization: `Bearer ${await getAccessToken()}`,
      },
    }
  );

  if (response.status === 404) {
    return { _notFound: true as const } as PayPalSubscriptionResponse;
  }

  return response.json() as Promise<PayPalSubscriptionResponse>;
}

export type PayPalSubscriptionResponse = {
  _notFound?: true;
  id?: string;
  status?: string;
  plan_id?: string;
  billing_info?: {
    last_payment?: {
      amount?: { value?: string; currency_code?: string };
      time?: string;
    };
  };
  [key: string]: unknown;
};

export async function getBillingPlan(planId: string) {
  const response = await paypalFetch(
    "get_plan", `/v1/billing/plans/${planId}`,
    {
      headers: {
        Authorization: `Bearer ${await getAccessToken()}`,
      },
    }
  );
  if (!response.ok) return null;
  return response.json() as Promise<{ id?: string; status?: string; name?: string }>;
}

async function postSubscriptionAction(
  subscriptionId: string,
  action: "activate" | "suspend",
  reason: string,
) {
  const response = await paypalFetch(
    `${action}_subscription`, `/v1/billing/subscriptions/${subscriptionId}/${action}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${await getAccessToken()}`,
      },
      body: JSON.stringify({ reason }),
    },
  );
  if (response.status === 204) return { success: true };
  return response.json();
}

export async function activateSubscription(
  subscriptionId: string,
  reason = "Customer requested reactivation",
) {
  return postSubscriptionAction(subscriptionId, "activate", reason);
}

export async function suspendSubscription(
  subscriptionId: string,
  reason = "Customer requested suspension",
) {
  return postSubscriptionAction(subscriptionId, "suspend", reason);
}

export function getPayPalApiBaseUrl(): string {
  return process.env.PAYPAL_MODE === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

/**
 * Every PayPal REST call goes through here. Responses are returned untouched;
 * when PayPal answers with an error (or the request fails), the operation,
 * status, PayPal's debug id and its error message are saved to paypal_api_log
 * for the admin PayPal Errors page. Request bodies, tokens and card details
 * are never stored. Logging can't break a payment: it never throws.
 */
async function paypalFetch(operation: string, path: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || "GET").toUpperCase();
  let response: Response;
  try {
    response = await fetch(`${getPayPalApiBaseUrl()}${path}`, init);
  } catch (error) {
    await logPaypalApiError({
      operation,
      method,
      path,
      status: 0,
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
  if (!response.ok) {
    let body: Record<string, unknown> = {};
    try {
      body = (await response.clone().json()) as Record<string, unknown>;
    } catch {
      /* not JSON */
    }
    const details = Array.isArray(body.details) ? JSON.stringify(body.details).slice(0, 2000) : null;
    await logPaypalApiError({
      operation,
      method,
      path,
      status: response.status,
      debugId: response.headers.get("paypal-debug-id") || (typeof body.debug_id === "string" ? body.debug_id : null),
      errorName:
        (typeof body.name === "string" && body.name) || (typeof body.error === "string" && body.error) || null,
      message:
        (typeof body.message === "string" && body.message) ||
        (typeof body.error_description === "string" && body.error_description) ||
        null,
      details,
    });
  }
  return response;
}

async function logPaypalApiError(entry: {
  operation: string;
  method: string;
  path: string;
  status: number;
  debugId?: string | null;
  errorName?: string | null;
  message?: string | null;
  details?: string | null;
}) {
  // Ids in the path (plan, subscription) help find the record in PayPal; no secrets live in paths.
  const path = entry.path.split("?")[0].slice(0, 255);
  console.error(
    `[paypal] ${entry.operation} ${entry.method} ${path} -> ${entry.status}`,
    entry.errorName || "",
    entry.message || "",
    entry.debugId ? `debug_id=${entry.debugId}` : "",
  );
  try {
    const { prisma } = await import("@/lib/prisma");
    await prisma.paypal_api_log.create({
      data: {
        operation: entry.operation.slice(0, 64),
        method: entry.method.slice(0, 8),
        path,
        status: entry.status,
        debug_id: entry.debugId?.slice(0, 64) ?? null,
        error_name: entry.errorName?.slice(0, 128) ?? null,
        message: entry.message?.slice(0, 2000) ?? null,
        details: entry.details ?? null,
        mode: process.env.PAYPAL_MODE === "live" ? "live" : "sandbox",
      },
    });
  } catch (error) {
    console.warn("[paypal] could not save API error log:", error instanceof Error ? error.message.split("\n")[0] : error);
  }
}

export interface PayPalWebhookHeaders {
  transmissionId: string;
  transmissionTime: string;
  transmissionSig: string;
  certUrl: string;
  authAlgo: string;
}

let listedWebhookIdsCache: { at: number; ids: string[] } | null = null;
const LISTED_WEBHOOK_IDS_TTL_MS = 10 * 60 * 1000;

async function listPaypalWebhookIds(): Promise<string[]> {
  const now = Date.now();
  if (
    listedWebhookIdsCache &&
    now - listedWebhookIdsCache.at < LISTED_WEBHOOK_IDS_TTL_MS
  ) {
    return listedWebhookIdsCache.ids;
  }
  try {
    const response = await paypalFetch(
      "list_webhooks",
      "/v1/notifications/webhooks",
      {
        headers: { Authorization: `Bearer ${await getAccessToken()}` },
      },
    );
    if (!response.ok) return listedWebhookIdsCache?.ids ?? [];
    const data = (await response.json()) as { webhooks?: { id?: string }[] };
    const ids = (data.webhooks ?? [])
      .map((w) => w.id?.trim())
      .filter((id): id is string => Boolean(id));
    listedWebhookIdsCache = { at: now, ids };
    return ids;
  } catch (error) {
    console.error("[paypal] list webhooks failed:", error);
    return listedWebhookIdsCache?.ids ?? [];
  }
}

async function webhookIdsToTry(): Promise<string[]> {
  const fromEnv = webhookIdsFromEnv();
  const fromApi = await listPaypalWebhookIds();
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const id of [...fromEnv, ...fromApi]) {
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

async function verifyWebhookSignatureWithId(
  headers: PayPalWebhookHeaders,
  rawEventJson: string,
  webhookId: string,
): Promise<boolean> {
  const response = await paypalFetch(
    "verify_webhook",
    "/v1/notifications/verify-webhook-signature",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${await getAccessToken()}`,
      },
      body: buildVerifyWebhookSignatureBody(
        {
          authAlgo: headers.authAlgo,
          certUrl: headers.certUrl,
          transmissionId: headers.transmissionId,
          transmissionSig: headers.transmissionSig,
          transmissionTime: headers.transmissionTime,
        },
        webhookId,
        rawEventJson,
      ),
    },
  );

  if (!response.ok) return false;

  const data = (await response.json()) as { verification_status?: string };
  return data.verification_status === "SUCCESS";
}

/**
 * Confirm this POST really came from PayPal. Tries PAYPAL_WEBHOOK_ID (and
 * PAYPAL_WEBHOOK_IDS) first, then every webhook registered on the PayPal
 * app — SALE.COMPLETED is often on a different webhook id than CREATED.
 *
 * `rawEventJson` must be the exact request body, not JSON.parse output.
 */
export async function verifyWebhookSignature(
  headers: PayPalWebhookHeaders,
  rawEventJson: string,
): Promise<boolean> {
  const ids = await webhookIdsToTry();
  if (ids.length === 0) {
    console.error("PAYPAL_WEBHOOK_ID is not configured");
    return false;
  }

  for (const webhookId of ids) {
    try {
      if (await verifyWebhookSignatureWithId(headers, rawEventJson, webhookId)) {
        return true;
      }
    } catch (error) {
      console.error("[paypal] webhook verify attempt failed:", error);
    }
  }

  console.error(
    `[paypal] webhook signature not SUCCESS after ${ids.length} webhook id(s); mode=${process.env.PAYPAL_MODE ?? "unset"}`,
  );
  return false;
}

export async function getAccessToken(): Promise<string> {
  const auth = Buffer.from(
    `${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`
  ).toString("base64");

  const response = await paypalFetch(
    "get_access_token", "/v1/oauth2/token",
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    }
  );

  const data = await response.json();
  return data.access_token;
}

export const PAYPAL_PRODUCT_NAME = "Referrals.com Subscription";

/**
 * Resolve the catalog product, preferring PAYPAL_PRODUCT_ID and then an
 * existing product with the same name. Without the name lookup every
 * abandoned checkout would leave a new product in the PayPal account.
 */
export async function getOrCreateProduct(): Promise<string> {
  const productId = process.env.PAYPAL_PRODUCT_ID;
  if (productId) return productId;

  const existing = await findProductIdByName(PAYPAL_PRODUCT_NAME);
  if (existing) return existing;

  const response = await paypalFetch(
    "create_product", "/v1/catalogs/products",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${await getAccessToken()}`,
      },
      body: JSON.stringify({
        name: PAYPAL_PRODUCT_NAME,
        type: "SERVICE",
        category: "SOFTWARE",
      }),
    }
  );

  const data = await response.json();
  return data.id;
}

async function findProductIdByName(name: string): Promise<string | null> {
  const token = await getAccessToken();

  for (let page = 1; page <= 5; page++) {
    const response = await paypalFetch(
      "list_products", `/v1/catalogs/products?page_size=20&page=${page}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!response.ok) return null;

    const data = (await response.json()) as {
      products?: { id?: string; name?: string }[];
    };
    const products = data.products ?? [];
    const match = products.find((p) => p.name === name && p.id);
    if (match?.id) return match.id;
    if (products.length < 20) return null;
  }

  return null;
}

/** Find an ACTIVE billing plan by exact name so plans are reused, not duplicated. */
export async function findSubscriptionPlanIdByName(
  name: string,
  productId?: string
): Promise<string | null> {
  const token = await getAccessToken();
  const productFilter = productId ? `&product_id=${encodeURIComponent(productId)}` : "";

  for (let page = 1; page <= 5; page++) {
    const response = await paypalFetch(
      "list_plans", `/v1/billing/plans?page_size=20&page=${page}${productFilter}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!response.ok) return null;

    const data = (await response.json()) as {
      plans?: { id?: string; name?: string; status?: string }[];
    };
    const plans = data.plans ?? [];
    const match = plans.find(
      (p) => p.name === name && p.id && (p.status ?? "ACTIVE") === "ACTIVE"
    );
    if (match?.id) return match.id;
    if (plans.length < 20) return null;
  }

  return null;
}
