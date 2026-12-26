import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ member_urls: { findMany: vi.fn() } }));
vi.mock("@/lib/prisma", () => ({ prisma: db, withPoolParams: (url: string) => url }));

import { parentDomains, siteCoveredByParent } from "./brand-site-check";

const added = new Date("2026-12-01T00:00:00Z");

describe("site check for an agency's subdomains", () => {
  beforeEach(() => db.member_urls.findMany.mockReset());

  it("lists the parents, never a bare ending", () => {
    expect(parentDomains("acme.toplocalvip.com")).toEqual(["toplocalvip.com"]);
    expect(parentDomains("a.b.example.com")).toEqual(["b.example.com", "example.com"]);
    expect(parentDomains("example.com")).toEqual([]);
  });

  it("counts a parent the same member really verified", async () => {
    db.member_urls.findMany.mockResolvedValue([
      { date_added: added, domain_verified_at: new Date("2026-12-02T00:00:00Z") },
    ]);
    expect(await siteCoveredByParent(7, "acme.toplocalvip.com")).toBe(true);
    expect(db.member_urls.findMany.mock.calls[0][0].where).toMatchObject({ member_id: 7 });
  });

  it("doesn't count a brand that was only stamped as verified", async () => {
    db.member_urls.findMany.mockResolvedValue([{ date_added: added, domain_verified_at: added }]);
    expect(await siteCoveredByParent(7, "acme.toplocalvip.com")).toBe(false);
  });
});
