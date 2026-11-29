"use client";

import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

type Props = {
  monthlyPlanId: number;
  annualPlanId: number;
  activePlanId: number;
  monthlyPrice: string;
  annualPrice: string;
  annualMonthlyEquiv: string;
  annualIsCheaper: boolean;
  brandId: number | null;
  goLiveCampaignId: number | null;
};

export function BillingPeriodToggle({
  monthlyPlanId,
  annualPlanId,
  activePlanId,
  monthlyPrice,
  annualPrice,
  annualMonthlyEquiv,
  annualIsCheaper,
  brandId,
  goLiveCampaignId,
}: Props) {
  const router = useRouter();
  const isAnnual = activePlanId === annualPlanId;

  function switchTo(planId: number) {
    if (planId === activePlanId) return;
    const params = new URLSearchParams();
    if (brandId) params.set("brandId", String(brandId));
    if (goLiveCampaignId) params.set("goLiveCampaign", String(goLiveCampaignId));
    const qs = params.toString();
    router.push(`/billing/plan/${planId}${qs ? `?${qs}` : ""}`);
  }

  return (
    <div className="mb-5 space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
        Billing period
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => switchTo(monthlyPlanId)}
          className={cn(
            "rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-all",
            !isAnnual
              ? "border-[#926efb] bg-violet-50 text-[#7c3aed] ring-2 ring-[#926efb]/20"
              : "border-gray-200 bg-white text-gray-700 hover:border-gray-300",
          )}
        >
          <span className="block font-semibold">Monthly</span>
          <span className="block text-xs text-gray-500">{monthlyPrice}/mo</span>
        </button>
        <button
          type="button"
          onClick={() => switchTo(annualPlanId)}
          className={cn(
            "relative rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-all",
            isAnnual
              ? "border-[#926efb] bg-violet-50 text-[#7c3aed] ring-2 ring-[#926efb]/20"
              : "border-gray-200 bg-white text-gray-700 hover:border-gray-300",
          )}
        >
          {annualIsCheaper && (
            <span className="absolute -top-2 right-2 rounded-full bg-green-500 px-2 py-0.5 text-[10px] font-bold text-white">
              Save
            </span>
          )}
          <span className="block font-semibold">Annual</span>
          <span className="block text-xs text-gray-500">
            {annualPrice}/yr · ~{annualMonthlyEquiv}/mo
          </span>
        </button>
      </div>
    </div>
  );
}
