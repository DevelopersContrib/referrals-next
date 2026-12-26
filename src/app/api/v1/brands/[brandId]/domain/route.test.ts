import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const db = vi.hoisted(() => ({
  member_keys: { findFirst: vi.fn() },
  api_call_history: { create: vi.fn() },
  member_urls: { findFirst: vi.fn(), findUnique: vi.fn() },
  brand_whitelabel: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
}));
const m = vi.hoisted(() => ({ paid: true, add: vi.fn(), remove: vi.fn(), held: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: db, withPoolParams: (url: string) => url }));
vi.mock("@/lib/member-subscription", () => ({
  getBrandEntitlement: async () => ({ hideBranding: m.paid }),
  isVnocBrand: (b: { in_vnoc?: boolean | null; vnoc_id?: number | null }) =>
    Boolean(b.in_vnoc) || b.vnoc_id != null,
}));
vi.mock("@/lib/brand-domains", async (original) => ({
  ...(await original<typeof import("@/lib/brand-domains")>()),
  vercelAddDomain: m.add,
  vercelRemoveDomain: m.remove,
  claimIsHeld: m.held,
  vercelProjectId: () => "prj",
  vercelDomainStatus: async () => ({ live: false, records: [{ type: "CNAME" }] }),
}));

import { DomainError } from "@/lib/brand-domains";
import { DELETE, GET, POST } from "./route";

const ctx = (brandId = "3") => ({ params: Promise.resolve({ brandId }) });
const req = (method: string, body?: object, key: string | null = "k") =>
  new NextRequest("https://www.referrals.com/api/v1/brands/3/domain", {
    method,
    headers: { "content-type": "application/json", ...(key ? { "x-api-key": key } : {}) },
    body: body && JSON.stringify(body),
  });
const connect = (domain: string) => POST(req("POST", { domain }), ctx());

describe("/v1/brands/:id/domain", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.paid = true;
    db.member_keys.findFirst.mockResolvedValue({ userid: 7 });
    db.member_urls.findFirst.mockResolvedValue({ id: 3, member_id: 7 });
    db.member_urls.findUnique.mockResolvedValue({ domain_verified_at: new Date(), in_vnoc: false, vnoc_id: null });
    db.brand_whitelabel.findFirst.mockResolvedValue(null);
    db.brand_whitelabel.findMany.mockResolvedValue([]);
  });

  it("connects an address and says which DNS record to add", async () => {
    const res = await connect("https://Acme.TopLocalVip.com/");
    expect(res.status).toBe(201);
    expect((await res.json()).data).toMatchObject({ domain: "acme.toplocalvip.com", status: { live: false } });
    expect(db.brand_whitelabel.create.mock.calls[0][0].data).toMatchObject({ url_id: 3, created_by: 7 });
  });

  it("needs a key and the caller's own brand", async () => {
    expect((await GET(req("GET", undefined, null), ctx())).status).toBe(401);
    db.member_urls.findFirst.mockResolvedValue(null);
    expect((await connect("acme.example.com")).status).toBe(404);
    expect((await GET(req("GET"), ctx("abc"))).status).toBe(404);
    expect(m.add).not.toHaveBeenCalled();
  });

  it("refuses unpaid and unverified brands, and referrals.com addresses", async () => {
    m.paid = false;
    expect(await (await connect("acme.example.com")).json()).toMatchObject({ code: "REQUIRES_SUBSCRIPTION" });
    m.paid = true;
    expect((await connect("acme.referrals.com")).status).toBe(400);
    db.member_urls.findUnique.mockResolvedValue({ domain_verified_at: null, in_vnoc: false, vnoc_id: null });
    expect((await connect("acme.example.com")).status).toBe(403);
    expect(m.add).not.toHaveBeenCalled();
  });

  it("won't take an address that's live on another brand", async () => {
    db.brand_whitelabel.findMany.mockResolvedValue([{ id: 9, domain: "acme.example.com", vercel_identifier: "prj" }]);
    m.held.mockResolvedValue(true);
    expect((await connect("acme.example.com")).status).toBe(409);
    expect(m.add).not.toHaveBeenCalled();
  });

  it("passes the real reason on, and saves nothing", async () => {
    m.add.mockRejectedValue(new DomainError("That domain is in use."));
    const res = await connect("acme.example.com");
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("That domain is in use.");
    expect(db.brand_whitelabel.create).not.toHaveBeenCalled();
  });

  it("disconnects", async () => {
    db.brand_whitelabel.findFirst.mockResolvedValue({ id: 4, domain: "acme.example.com", vercel_identifier: "prj" });
    expect((await DELETE(req("DELETE"), ctx())).status).toBe(200);
    expect(m.remove).toHaveBeenCalledWith("acme.example.com");
  });
});
