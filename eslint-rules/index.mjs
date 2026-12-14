import { prismaRequireOrderby } from "./prisma-require-orderby.mjs";

export const localPlugin = {
  rules: {
    "prisma-require-orderby": prismaRequireOrderby,
  },
};
