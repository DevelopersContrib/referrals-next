import { after } from "next/server";
import { ZapierIntegration } from "@/lib/integrations/zapier";
import { syncParticipantToMailchimp } from "@/lib/integrations/mailchimp-sync";

/**
 * Webhooks and Mailchimp for a new participant. Runs after the response, so it
 * never slows a sign-up and isn't cut off when the function stops.
 */
export function fireSignupSideEffects(
  ownerId: number,
  participant: {
    id: number;
    email: string;
    name: string;
    campaign_id: number;
    date_signedup: Date;
  },
) {
  after(async () => {
    await Promise.allSettled([
      ZapierIntegration.fireSignupEvent(ownerId, participant),
      syncParticipantToMailchimp(
        participant.campaign_id,
        participant.email,
        participant.name,
      ),
    ]);
  });
}
