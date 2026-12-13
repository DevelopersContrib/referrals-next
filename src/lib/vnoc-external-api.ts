/**
 * VNOC external API client for domain truth lookups.
 *
 * Uses the public MCP endpoint:
 *   GET {VNOC_API_URL}/api/v1/mcp/domains/truth?domain=<domain>
 *   Header: x-api-key: {VNOC_EXTERNAL_API_KEY}
 *
 * Both env vars must be set. If either is missing this is a no-op (returns
 * not-matched), never throws.
 */

export interface VnocExternalResult {
  matched: boolean;
  vnocDomainId: number | null;
  name: string | null;
  description: string | null;
}

export type VnocExternalLookup = (domain: string) => Promise<VnocExternalResult>;

const EMPTY: VnocExternalResult = {
  matched: false,
  vnocDomainId: null,
  name: null,
  description: null,
};

const TIMEOUT_MS = 5000;

export async function lookupVnocExternalApi(domain: string): Promise<VnocExternalResult> {
  const baseUrl = process.env.VNOC_API_URL;
  const apiKey = process.env.VNOC_EXTERNAL_API_KEY;

  if (!baseUrl || !apiKey) {
    console.warn("[vnoc-external-api] VNOC_API_URL or VNOC_EXTERNAL_API_KEY not set — skipping lookup");
    return EMPTY;
  }

  try {
    const url = `${baseUrl.replace(/\/+$/, "")}/api/v1/mcp/domains/truth?domain=${encodeURIComponent(domain)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    let res: Response;
    try {
      res = await fetch(url, {
        headers: { "x-api-key": apiKey },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      console.error(`[vnoc-external-api] ${domain}: HTTP ${res.status}`);
      return EMPTY;
    }

    const data = (await res.json()) as {
      domain_id?: number;
      DomainId?: number;
      name?: string;
      title?: string;
      description?: string;
    };

    const domainId = data.domain_id ?? data.DomainId ?? null;
    if (domainId == null || typeof domainId !== "number") return EMPTY;

    return {
      matched: true,
      vnocDomainId: domainId,
      name: data.name ?? data.title ?? null,
      description: data.description ?? null,
    };
  } catch (err) {
    console.error("[vnoc-external-api] lookup error (non-fatal):", err);
    return EMPTY;
  }
}
