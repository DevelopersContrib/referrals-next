import { noDirectNotfoundCancelWrite } from "./no-direct-notfound-cancel-write.mjs";
import { noDuplicateVnocHelpers } from "./no-duplicate-vnoc-helpers.mjs";
import { noInlineDomainSlug } from "./no-inline-domain-slug.mjs";
import { noInlinePaypalPlanGuard } from "./no-inline-paypal-plan-guard.mjs";
import { noOutboundHrefFallback } from "./no-outbound-href-fallback.mjs";
import { prismaRequireOrderby } from "./prisma-require-orderby.mjs";

export const localPlugin = {
  rules: {
    "no-direct-notfound-cancel-write": noDirectNotfoundCancelWrite,
    "no-duplicate-vnoc-helpers": noDuplicateVnocHelpers,
    "no-inline-domain-slug": noInlineDomainSlug,
    "no-inline-paypal-plan-guard": noInlinePaypalPlanGuard,
    "no-outbound-href-fallback": noOutboundHrefFallback,
    "prisma-require-orderby": prismaRequireOrderby,
  },
};
