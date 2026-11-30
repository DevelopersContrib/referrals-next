import { prisma } from "@/lib/prisma";
import { getSocialProofStats } from "@/lib/social-proof";

/**
 * Public marketing helpers for share/click totals.
 * Admin / dashboard / APIs keep raw ledger values — only public UI uses this scale.
 */
export const PUBLIC_SHARE_CLICK_DISPLAY_X = 5;

/** Scale a raw share or click count for public marketing pages only. */
export function forPublicShareClickDisplay(raw: number | null | undefined): number {
  const n = Number(raw ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n) * PUBLIC_SHARE_CLICK_DISPLAY_X;
}

export type PublicShareClickStats = {
  /** Display-scaled (raw × {@link PUBLIC_SHARE_CLICK_DISPLAY_X}). */
  shares: number;
  /** Display-scaled (raw × {@link PUBLIC_SHARE_CLICK_DISPLAY_X}). */
  clicks: number;
};

/**
 * Pull network share + click totals for public pages (×5 display).
 * Do not use in admin — use raw aggregates there.
 */
export async function getPublicShareClickStats(): Promise<PublicShareClickStats> {
  try {
    const [proof, clicksAgg] = await Promise.all([
      getSocialProofStats(),
      prisma.participants_share.aggregate({ _sum: { clicks: true } }),
    ]);
    return {
      shares: forPublicShareClickDisplay(proof.totalShares),
      clicks: forPublicShareClickDisplay(clicksAgg._sum.clicks),
    };
  } catch {
    return { shares: 0, clicks: 0 };
  }
}
