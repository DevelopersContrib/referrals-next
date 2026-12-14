import { noDuplicateVnocHelpers } from "./no-duplicate-vnoc-helpers.mjs";
import { noInlineDomainSlug } from "./no-inline-domain-slug.mjs";
import { prismaRequireOrderby } from "./prisma-require-orderby.mjs";

export const localPlugin = {
  rules: {
    "no-duplicate-vnoc-helpers": noDuplicateVnocHelpers,
    "no-inline-domain-slug": noInlineDomainSlug,
    "prisma-require-orderby": prismaRequireOrderby,
  },
};
