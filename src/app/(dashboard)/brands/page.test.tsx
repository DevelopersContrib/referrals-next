import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const db = vi.hoisted(() => ({
  member_urls: { count: vi.fn(), findMany: vi.fn() },
}));
const getBrandEntitlement = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: db, withPoolParams: (url: string) => url }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "7" } }) }));
vi.mock("@/lib/member-subscription", () => ({
  getBrandEntitlement,
  brandShouldShowUpgradeCta: () => false,
}));
vi.mock("@/components/brands/brand-upgrade-cta", () => ({ BrandUpgradeCta: () => null }));

import BrandsPage from "./page";

const brand = (id: number) => ({
  id,
  domain: `brand${id}.com`,
  url: `https://brand${id}.com`,
  logo_url: null,
  date_added: new Date("2026-01-01"),
  in_vnoc: false,
  vnoc_id: null,
});
const render = async (query: Record<string, string | string[]>) =>
  renderToStaticMarkup(await BrandsPage({ searchParams: Promise.resolve(query) }));

describe("Manage brands", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getBrandEntitlement.mockResolvedValue({ isPaid: true });
    db.member_urls.count.mockResolvedValue(20890);
    db.member_urls.findMany.mockImplementation(async ({ take }: { take: number }) =>
      Array.from({ length: take }, (_, i) => brand(i + 1)),
    );
  });

  it("loads 50 brands at a time, however many the account has", async () => {
    const html = await render({});
    expect(db.member_urls.findMany.mock.calls[0][0]).toMatchObject({
      where: { member_id: 7 },
      skip: 0,
      take: 50,
      select: { in_vnoc: true, vnoc_id: true },
    });
    expect(getBrandEntitlement).toHaveBeenCalledTimes(50);
    expect(html).toContain("20,890");
    expect(html).toContain("Page 1 of 418");
  });

  it("keeps the search on the next page and never leaves the account", async () => {
    db.member_urls.count.mockResolvedValue(120);
    const html = await render({ search: " realty ", page: "2" });
    const { where, skip } = db.member_urls.findMany.mock.calls[0][0];
    expect(where.member_id).toBe(7);
    expect(where.OR).toEqual([
      { domain: { contains: "realty" } },
      { url: { contains: "realty" } },
    ]);
    expect(skip).toBe(50);
    expect(html).toContain("page=3&amp;search=realty");
  });

  it.each([["0", 0], ["-4", 0], ["abc", 0], ["99999", 20850]])(
    "keeps page %s inside the list",
    async (page, skip) => {
      await render({ page });
      expect(db.member_urls.findMany.mock.calls[0][0].skip).toBe(skip);
    },
  );

  it("tells an empty search apart from an account with no brands", async () => {
    db.member_urls.count.mockResolvedValue(0);
    db.member_urls.findMany.mockResolvedValue([]);
    expect(await render({ search: "zzz" })).toContain("No brands match");
    const empty = await render({});
    expect(empty).toContain("No Brands Yet");
    expect(empty).not.toContain('type="search"');
  });
});
