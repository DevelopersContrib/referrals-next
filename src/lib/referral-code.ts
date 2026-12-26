import { decodeShareCode, parseShareCode } from "@/lib/encryption";

export type ReferralCode = {
  campaignId: number;
  socialType: number;
  participantId: number;
  invitedEmailId?: number;
};

/**
 * Read the code from a share link. Takes the code alone or the whole
 * https://www.referrals.com/t/... link, in today's or the older format.
 */
export function parseReferralCode(raw: unknown): ReferralCode | null {
  if (typeof raw !== "string") return null;
  let code = raw.trim();
  const inLink = code.match(/\/t2?\/([^/?#]+)/);
  if (inLink) code = inLink[1];
  try {
    code = decodeURIComponent(code);
    const share = parseShareCode(decodeShareCode(code));
    if (!(share.campaignId > 0) || !(share.participantId > 0)) return null;
    return {
      campaignId: share.campaignId,
      socialType: parseInt(share.socialType, 10) || 0,
      participantId: share.participantId,
      invitedEmailId: share.invitedEmailId || undefined,
    };
  } catch {
    return null;
  }
}
