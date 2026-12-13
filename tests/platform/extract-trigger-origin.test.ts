// Deploy previews: process.env.URL is the PRODUCTION url, so the extract trigger must use the request's own origin.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../app/api/documents/extract/route";
import { triggerBackgroundExtraction } from "../../lib/platform/uploads";

const PREVIEW = "https://deploy-preview-16--recoup.test";
const PROD = "https://recoup.test";

let calls: { url: string; method: string }[];

beforeEach(() => {
  calls = [];
  vi.stubEnv("RECOUP_STORE", "memory");
  vi.stubEnv("DATA_SOURCE", "upload");
  vi.stubEnv("URL", PROD);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input instanceof Request ? input.url : input), method: init?.method ?? "GET" });
      return new Response(null, { status: 202 });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const pdf = () => {
  const bytes = new Uint8Array(64);
  bytes.set(new TextEncoder().encode("%PDF-1.4\n"));
  return bytes;
};

describe("extract trigger origin", () => {
  it("POST /api/documents/extract triggers the background function on the request's origin only", async () => {
    const fd = new FormData();
    fd.set("file", new File([pdf() as BlobPart], "lease.pdf", { type: "application/pdf" }));
    fd.set("kind", "lease");
    const res = await POST(new Request(`${PREVIEW}/api/documents/extract`, { method: "POST", body: fd }));
    expect(res.status).toBe(202);
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts.map((c) => c.url)).toEqual([`${PREVIEW}/api/background/extract`]);
    expect(calls.some((c) => c.url.startsWith(PROD))).toBe(false);
  });

  it("triggerBackgroundExtraction(id, origin) posts to the given origin", async () => {
    await triggerBackgroundExtraction("abc", PREVIEW);
    expect(calls.map((c) => c.url)).toEqual([`${PREVIEW}/api/background/extract`]);
  });

  it("falls back to URL without an origin, and does nothing when URL is unset", async () => {
    await triggerBackgroundExtraction("abc");
    expect(calls.map((c) => c.url)).toEqual([`${PROD}/api/background/extract`]);
    calls.length = 0;
    vi.stubEnv("URL", undefined);
    await triggerBackgroundExtraction("abc", PREVIEW);
    expect(calls).toEqual([]);
  });
});
