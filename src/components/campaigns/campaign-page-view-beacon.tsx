"use client";

import { useEffect } from "react";

/**
 * Counts a public campaign landing visit into campaign_widget_impressions
 * (same ledger as the embed widget). Once per browser tab session per campaign
 * so refresh storms don't inflate the number.
 */
export function CampaignPageViewBeacon({ campaignId }: { campaignId: number }) {
  useEffect(() => {
    if (!campaignId) return;
    const key = `rf_campaign_view_${campaignId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* private mode — still try to count once this mount */
    }
    void fetch("/api/widget/impression", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campaignId }),
      keepalive: true,
    }).catch(() => {});
  }, [campaignId]);

  return null;
}
