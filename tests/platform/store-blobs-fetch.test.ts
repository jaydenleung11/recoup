// Regression: GET /api/entitlement, /api/renewal, /api/market, /api/inquiries/[id] and /api/inquiries/draft/[id] hung
// until Netlify's 30s limit. Root cause (reproduced with `next start` + a local Blobs server): @netlify/blobs get()
// handles a 404 (missing key) with `await res.body.cancel()`, and on a response from Next.js's patched fetch inside a
// production request that cancel() never settles. This test uses the REAL @netlify/blobs SDK and stands in for Next's
// patched fetch with one whose response bodies never finish cancelling.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStore, resetStoreForTests } from "@/lib/store";

const g = globalThis as typeof globalThis & { netlifyBlobsContext?: string };
const EDGE = "http://blobs.test.invalid";

/** A body whose cancel() never resolves, like the Response Next.js's patched fetch returns in a production request. */
function stuckCancelBody(text: string): ReadableStream<Uint8Array> {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new TextEncoder().encode(text));
      c.close();
    },
  });
  Object.defineProperty(body, "cancel", { value: () => new Promise<void>(() => {}) });
  return body;
}

/** Fake Blobs edge: 404 for every key except entitlement/premium, list returns no blobs. */
function fakeNextFetch(input: RequestInfo | URL): Promise<Response> {
  const url = new URL(String(input instanceof Request ? input.url : input));
  if (url.searchParams.has("prefix") || url.pathname.endsWith("/recoup")) {
    return Promise.resolve(new Response(stuckCancelBody(JSON.stringify({ blobs: [], directories: [] })), { status: 200 }));
  }
  if (url.pathname.endsWith("/entitlement/premium")) {
    return Promise.resolve(new Response(stuckCancelBody(JSON.stringify({ tier: "premium" })), { status: 200 }));
  }
  return Promise.resolve(new Response(stuckCancelBody("Not found"), { status: 404 }));
}

/** Resolve within ms or fail with a clear reason (instead of a bare vitest timeout). */
function within<T>(p: Promise<T>, ms = 1500): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`store call hung for ${ms}ms`)), ms)),
  ]);
}

beforeEach(() => {
  resetStoreForTests();
  vi.stubEnv("RECOUP_STORE", "");
  g.netlifyBlobsContext = Buffer.from(
    JSON.stringify({ siteID: "site", token: "test-token", edgeURL: EDGE, uncachedEdgeURL: EDGE }),
  ).toString("base64");
  vi.stubGlobal("fetch", vi.fn(fakeNextFetch));
});
afterEach(() => {
  delete g.netlifyBlobsContext;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetStoreForTests();
});

describe("BlobsStore over Next's patched fetch", () => {
  it("get() of a missing key resolves undefined instead of hanging on body.cancel()", async () => {
    await expect(within(getStore().get("entitlement/demo"))).resolves.toBeUndefined();
  });

  it("getBytes() of a missing key resolves undefined instead of hanging", async () => {
    await expect(within(getStore().getBytes("upload/missing"))).resolves.toBeUndefined();
  });

  it("still returns stored values and lists through the global (Next) fetch", async () => {
    await expect(within(getStore().get("entitlement/premium"))).resolves.toEqual({ tier: "premium" });
    await expect(within(getStore().list("thread/"))).resolves.toEqual([]);
    expect(vi.mocked(globalThis.fetch)).toHaveBeenCalled();
  });
});
