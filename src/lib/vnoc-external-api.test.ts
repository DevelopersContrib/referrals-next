import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lookupVnocExternalApi } from "./vnoc-external-api";

describe("lookupVnocExternalApi", () => {
  const origUrl = process.env.VNOC_API_URL;
  const origKey = process.env.VNOC_EXTERNAL_API_KEY;

  beforeEach(() => {
    process.env.VNOC_API_URL = "https://api.vnoc.example/";
    process.env.VNOC_EXTERNAL_API_KEY = "test-key";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    if (origUrl === undefined) delete process.env.VNOC_API_URL;
    else process.env.VNOC_API_URL = origUrl;
    if (origKey === undefined) delete process.env.VNOC_EXTERNAL_API_KEY;
    else process.env.VNOC_EXTERNAL_API_KEY = origKey;
  });

  it("returns not-matched when env vars are missing without calling fetch", async () => {
    delete process.env.VNOC_API_URL;
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const res = await lookupVnocExternalApi("mortgagerefi.com");
    expect(res).toEqual({
      matched: false,
      vnocDomainId: null,
      name: null,
      description: null,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns matched domain_id and passes AbortSignal to fetch", async () => {
    let capturedSignal: AbortSignal | null | undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      capturedSignal = init?.signal;
      return new Response(
        JSON.stringify({
          domain_id: 16537,
          name: "MortgageRefi.com",
          description: "Refi",
        }),
        { status: 200 },
      );
    });

    const res = await lookupVnocExternalApi("mortgagerefi.com");
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    expect(res).toEqual({
      matched: true,
      vnocDomainId: 16537,
      name: "MortgageRefi.com",
      description: "Refi",
    });
  });

  it("reads registry.domain_id from the live VNOC truth payload", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      return new Response(
        JSON.stringify({
          domain: "mortgagerefi.com",
          registry: { found: true, domain_id: 16537, title: "MortgageRefi.com" },
        }),
        { status: 200 },
      );
    });

    const res = await lookupVnocExternalApi("mortgagerefi.com");
    expect(res).toEqual({
      matched: true,
      vnocDomainId: 16537,
      name: "MortgageRefi.com",
      description: null,
    });
  });

  it("aborts slow requests after timeout and returns not-matched", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});

    let aborted = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );

    const pending = lookupVnocExternalApi("slow.example");
    await vi.advanceTimersByTimeAsync(20000);
    const res = await pending;

    expect(aborted).toBe(true);
    expect(res.matched).toBe(false);
    expect(res.vnocDomainId).toBeNull();
  });
});
