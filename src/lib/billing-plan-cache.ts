/**
 * In-memory TTL cache for PayPal billing-plan liveness checks.
 *
 * Env-gated plan IDs (annual brand, intro offer) are validated against PayPal
 * before checkout. This cache avoids hitting PayPal on every page load while
 * still catching genuinely deleted plans (404).
 *
 * - A "live" result is cached for LIVE_TTL_MS (5 minutes).
 * - A "dead" (404) result is cached for DEAD_TTL_MS (60 seconds) to allow
 *   quick recovery if the plan is recreated.
 * - PayPal outages (5xx, network errors) return the last known state or
 *   optimistically assume the plan is live, so checkout is never blocked
 *   by a transient PayPal issue.
 */

import { getBillingPlan } from "@/lib/paypal";

const LIVE_TTL_MS = 5 * 60 * 1000;
const DEAD_TTL_MS = 60 * 1000;

type CacheEntry = {
  live: boolean;
  checkedAt: number;
};

const cache = new Map<string, CacheEntry>();

function isExpired(entry: CacheEntry): boolean {
  const ttl = entry.live ? LIVE_TTL_MS : DEAD_TTL_MS;
  return Date.now() - entry.checkedAt > ttl;
}

/**
 * Check whether a PayPal billing plan exists and is reachable.
 *
 * Returns `true` (plan exists) or `false` (definite 404). On transient
 * errors (5xx, network), returns the cached state or `true` (optimistic)
 * so checkout proceeds.
 */
export async function isPaypalPlanLive(planId: string): Promise<boolean> {
  const cached = cache.get(planId);
  if (cached && !isExpired(cached)) return cached.live;

  try {
    const plan = await getBillingPlan(planId);
    const live = plan != null;
    cache.set(planId, { live, checkedAt: Date.now() });
    return live;
  } catch {
    if (cached) return cached.live;
    return true;
  }
}

/** Exposed for testing only. */
export function _clearPlanCache() {
  cache.clear();
}
