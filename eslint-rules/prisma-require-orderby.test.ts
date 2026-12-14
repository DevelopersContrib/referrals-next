import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { prismaRequireOrderby } from "./prisma-require-orderby.mjs";

function lintCode(code: string) {
  const linter = new Linter({ configType: "flat" });
  return linter.verify(code, [
    {
      files: ["**/*.ts", "**/*.js"],
      plugins: { local: { rules: { "prisma-require-orderby": prismaRequireOrderby } } },
      rules: { "local/prisma-require-orderby": "error" },
    },
  ]);
}

describe("local/prisma-require-orderby", () => {
  it("flags findFirst with where.OR and no orderBy (exact add-mortgage-brands regression)", () => {
    const messages = lintCode(`
      const existing = await prisma.member_urls.findFirst({
        where: { OR: [{ domain }, { domain: \`www.\${domain}\` }] },
        select: { id: true },
      });
    `);
    expect(messages).toHaveLength(1);
    expect(messages[0].ruleId).toBe("local/prisma-require-orderby");
    expect(messages[0].message).toContain("orderBy");
  });

  it("flags findMany with take and no orderBy", () => {
    const messages = lintCode(`
      const rows = await prisma.member_urls.findMany({
        where: { member_id: 1 },
        take: 10,
      });
    `);
    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain("`take`");
    expect(messages[0].message).toContain("orderBy");
  });

  it("flags findFirst with take and no orderBy", () => {
    const messages = lintCode(`
      const row = await tx.member_urls.findFirst({
        where: { member_id: 1 },
        take: 1,
      });
    `);
    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain("orderBy");
  });

  it("passes when orderBy is provided", () => {
    const messages = lintCode(`
      const existing = await prisma.member_urls.findFirst({
        where: { OR: [{ domain }, { domain: \`www.\${domain}\` }] },
        orderBy: { id: "asc" },
        select: { id: true },
      });
      const rows = await prisma.member_urls.findMany({
        where: { member_id: 1 },
        orderBy: { date_added: "desc" },
        take: 10,
      });
    `);
    expect(messages).toHaveLength(0);
  });

  it("does not flag findFirst without OR/take or findMany without take", () => {
    const messages = lintCode(`
      const byId = await prisma.member_urls.findFirst({
        where: { id: 1, member_id: 2 },
      });
      const all = await prisma.members.findMany({
        where: { OR: [{ is_admin: true }, { email: "a@b.com" }] },
        select: { id: true },
      });
    `);
    expect(messages).toHaveLength(0);
  });
});
