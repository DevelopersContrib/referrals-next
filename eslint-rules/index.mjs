import { noDuplicateVnocHelpers } from "./no-duplicate-vnoc-helpers.mjs";
import { prismaRequireOrderby } from "./prisma-require-orderby.mjs";

export const localPlugin = {
  rules: {
    "no-duplicate-vnoc-helpers": noDuplicateVnocHelpers,
    "prisma-require-orderby": prismaRequireOrderby,
  },
};
