"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SiteVerifyCard } from "@/components/onboarding/site-verify-card";

/**
 * Site check on the campaign page. Building a campaign needs no code; going
 * public does. A paid brand goes live as soon as the check passes.
 */
export function CampaignVerifyStep({
  brandId,
  campaignId,
  domain,
  entitled,
}: {
  brandId: number;
  campaignId: number;
  domain: string;
  entitled: boolean;
}) {
  const router = useRouter();
  const [verified, setVerified] = useState(false);

  const onVerified = useCallback(async () => {
    setVerified(true);
    if (!entitled) {
      router.refresh();
      return;
    }
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/go-live`, { method: "POST" });
      if (res.ok) {
        router.replace(`/brands/${brandId}/campaigns/${campaignId}?live=1`);
      } else {
        toast.error("Your site is verified. Press Go Live to publish.");
      }
    } catch {
      toast.error("Your site is verified. Press Go Live to publish.");
    }
    router.refresh();
  }, [brandId, campaignId, entitled, router]);

  return (
    <div id="verify-site" className="scroll-mt-20 [&>div]:mt-0">
      <SiteVerifyCard
        brandId={brandId}
        domain={domain}
        token={null}
        verified={verified}
        onVerified={onVerified}
      />
    </div>
  );
}
