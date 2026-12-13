// T15: reviewer findings R-T3T5 (M1 job timeout, M2 no demo threads on real data, m2 id validation, m3 log leak, trigger contract).
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtractedDocument, InquiryThread } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";
import { getStore } from "../../lib/store";

const extractor = vi.hoisted(() => ({ extractDocument: vi.fn() }));
vi.mock("../../lib/extract", () => ({ extractDocument: extractor.extractDocument }));
// runAudit throws NotImplemented in live mode on this branch (Lane 3 not merged): give the dashboard an audit to derive from.
vi.mock("../../lib/detect", async () => {
  const { loadFixture: load } = await import("../../lib/fixtures");
  return { runAudit: () => load("demo.audit"), compareRenewal: () => load("renewal.demo").expected };
});

import { createUpload, getExtraction, runExtraction } from "../../lib/platform/uploads";
import { listThreads } from "../../lib/platform/inquiries";
import { GET as dashboardGET } from "../../app/api/dashboard/route";
import { GET as listGET } from "../../app/api/inquiries/route";
import { GET as threadGET } from "../../app/api/inquiries/[id]/route";
import { PATCH as statusPATCH } from "../../app/api/inquiries/[id]/status/route";
import { POST as extractPOST } from "../../app/api/documents/extract/route";
import { GET as docGET } from "../../app/api/documents/[id]/route";

const usd = (cents: number) => ({ cents, currency: "USD" as const });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as any;
const pdf = (size = 64) => {
  const b = new Uint8Array(size);
  b.set(new TextEncoder().encode("%PDF-1.4\n"));
  return b;
};
const leaseDoc = (): ExtractedDocument => ({ ...loadFixture("extract.lease"), fileName: "lease.pdf" });
const newUpload = (kind: "lease" | "invoice" | "renewal" = "lease") =>
  createUpload({ fileName: "lease.pdf", mimeType: "application/pdf", bytes: pdf(), kind });
const getDoc = (id: string) => docGET(new Request(`http://test/api/documents/${id}`), ctx(id));
const postExtract = (origin = "http://test") => {
  const fd = new FormData();
  fd.set("file", new File([pdf() as BlobPart], "lease.pdf", { type: "application/pdf" }));
  fd.set("kind", "lease");
  return extractPOST(new Request(`${origin}/api/documents/extract`, { method: "POST", body: fd }));
};

const clearStore = async () => {
  const store = getStore();
  for (const key of await store.list("")) await store.delete(key);
};
const savedDataSource = process.env.DATA_SOURCE;
const setDataSource = (v: string | undefined) => {
  if (v === undefined) delete process.env.DATA_SOURCE;
  else process.env.DATA_SOURCE = v;
};

beforeEach(async () => {
  vi.stubEnv("RECOUP_STORE", "memory");
  vi.stubEnv("URL", "");
  extractor.extractDocument.mockReset();
  extractor.extractDocument.mockResolvedValue(leaseDoc());
  await clearStore();
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await clearStore();
  vi.unstubAllEnvs();
  setDataSource(savedDataSource);
});

async function seedDoneLease() {
  const id = randomUUID();
  const document = { ...loadFixture("extract.lease"), fileName: "lease.pdf" };
  await getStore().set(`upload-meta/${id}`, { fileName: "lease.pdf", mimeType: "application/pdf", kind: "lease" });
  await getStore().set(`extracted/${id}`, { id, status: "done", document });
}

// ---------- (a) M2: real data never mixes with demo threads ----------
describe.each(["live", "upload"])("(a) DATA_SOURCE=%s excludes demo fixture threads", (dataSource) => {
  beforeEach(() => setDataSource(dataSource));

  const stored = (): InquiryThread => ({
    id: "real-1",
    findingIds: ["f-real"],
    status: "resolved",
    to: "pm@example.com",
    subject: "Clarification",
    events: [{ at: "2026-12-07T15:00:00Z", type: "sent", summary: "sent" }],
    recovered: usd(2500),
  });

  it.each(["issues", "clean"] as const)("listThreads(%s) with an empty store is []", async (mode) => {
    expect(await listThreads(mode)).toEqual([]);
  });

  it.each(["issues", "clean"] as const)("listThreads(%s) returns only stored threads", async (mode) => {
    await getStore().set("thread/real-1", stored());
    expect((await listThreads(mode)).map((t) => t.id)).toEqual(["real-1"]);
  });

  it("GET /api/inquiries (no ?fixture) lists no demo threads", async () => {
    expect(await (await listGET(new Request("http://test/api/inquiries"))).json()).toEqual([]);
  });

  it("GET /api/inquiries/:id does not serve a demo thread", async () => {
    const res = await threadGET(new Request("http://test/api/inquiries/inq-2026-12-rent"), ctx("inq-2026-12-rent"));
    expect(res.status).toBe(404);
  });

  it("PATCH status cannot materialise a demo thread", async () => {
    const res = await statusPATCH(
      new Request("http://test/api/inquiries/inq-2026-12-rent/status", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "resolved", recovered: usd(100) }),
      }),
      ctx("inq-2026-12-rent"),
    );
    expect(res.status).toBe(404);
    expect(await getStore().list("thread/")).toEqual([]);
  });

  it.each(["", "?fixture=issues", "?fixture=clean"])("GET /api/dashboard%s counts only stored threads", async (qs) => {
    // Live reads the signed-ingest snapshot; upload builds it from done extraction jobs (T9: it ignores the ingest snapshot).
    if (dataSource === "live") await getStore().set("snapshot/demo", loadFixture("demo.snapshot"));
    else await seedDoneLease();
    const empty = await (await dashboardGET(new Request(`http://test/api/dashboard${qs}`))).json();
    expect(empty.confirmedSavings).toEqual(usd(0)); // not the demo $180
    expect(empty.activeInquiries).toBe(0); // not the demo 2

    await getStore().set("thread/real-1", stored());
    const withOne = await (await dashboardGET(new Request(`http://test/api/dashboard${qs}`))).json();
    expect(withOne.confirmedSavings).toEqual(usd(2500));
    expect(withOne.activeInquiries).toBe(0);
  });
});

// ---------- (b) M1: stale processing jobs time out ----------
describe("(b) extraction timeout", () => {
  beforeEach(() => {
    setDataSource("live");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
  });
  const advance = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

  it("is still processing just inside the default 5 minute window", async () => {
    const job = await newUpload();
    advance(5 * 60_000 - 1000);
    expect(await (await getDoc(job.id)).json()).toEqual({ id: job.id, status: "processing" });
  });

  it("reads back failed with extraction_timeout after the default 5 minutes", async () => {
    const job = await newUpload();
    advance(5 * 60_000 + 1000);
    const res = await getDoc(job.id);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("failed");
    expect(JSON.stringify(body)).toContain("extraction_timeout");
    expect(body.document).toBeUndefined();
  });

  it("honours EXTRACTION_TIMEOUT_MS", async () => {
    vi.stubEnv("EXTRACTION_TIMEOUT_MS", "10000");
    const job = await newUpload();
    advance(9000);
    expect((await (await getDoc(job.id)).json()).status).toBe("processing");
    advance(2000);
    const body = await (await getDoc(job.id)).json();
    expect(body.status).toBe("failed");
    expect(JSON.stringify(body)).toContain("extraction_timeout");
  });

  it("a job that finished in time is never timed out afterwards", async () => {
    const job = await newUpload();
    await runExtraction(job.id);
    advance(60 * 60_000);
    expect(await (await getDoc(job.id)).json()).toEqual({ id: job.id, status: "done", document: leaseDoc() });
  });

  it("getExtraction applies the same timeout", async () => {
    const job = await newUpload();
    advance(5 * 60_000 + 1000);
    expect((await getExtraction(job.id))?.status).toBe("failed");
  });
});

// ---------- (c) m2: ids are validated before they touch the store ----------
describe("(c) document id validation", () => {
  const bad = [
    "../secrets",
    "a/b",
    "..%2F..%2Fsnapshot%2Fdemo",
    "upload/abc",
    "x".repeat(200),
    "not-a-uuid",
    "ABCDEF",
    "id with spaces",
    "",
  ];

  it.each(bad)("GET /api/documents/%j is 400 or 404 and never reads that key", async (id) => {
    const store = getStore();
    const get = vi.spyOn(store, "get");
    const getBytes = vi.spyOn(store, "getBytes");
    const list = vi.spyOn(store, "list");
    const res = await getDoc(id);
    expect([400, 404]).toContain(res.status);
    const touched = [...get.mock.calls, ...getBytes.mock.calls, ...list.mock.calls].map((c) => String(c[0]));
    expect(touched.filter((k) => k.includes(id) && id !== "")).toEqual([]);
    expect(touched).toEqual([]); // an invalid id should be rejected before any store access
  });

  it("generated ids match the format the route accepts", async () => {
    const job = await newUpload();
    expect(job.id).toMatch(/^[0-9a-f-]{36}$/);
    expect((await getDoc(job.id)).status).toBe(200);
  });

  it("a well-formed but unknown id is 404 document_not_found", async () => {
    const res = await getDoc("00000000-0000-4000-8000-000000000000");
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe("document_not_found");
  });

  it("runExtraction refuses a malformed id without writing anything", async () => {
    const before = await getStore().list("");
    const job = await runExtraction("../../snapshot/demo");
    expect(job.status).toBe("failed");
    expect(await getStore().list("")).toEqual(before);
    expect(extractor.extractDocument).not.toHaveBeenCalled();
  });
});

// ---------- (d) background trigger contract ----------
describe("(d) POST /api/documents/extract background trigger", () => {
  beforeEach(() => setDataSource("live"));

  it("with URL set: fetch exactly once, POST ${request origin}/api/background/extract, body {id}", async () => {
    vi.stubEnv("URL", "https://recoup.example.test");
    extractor.extractDocument.mockReturnValue(new Promise(() => {}));
    const fetchMock = vi.fn(async () => new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await postExtract("https://recoup.example.test"); // the trigger targets the request's own origin
    expect(res.status).toBe(202);
    const { id } = await res.json();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [target, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(target)).toBe("https://recoup.example.test/api/background/extract");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ id });
  });

  it("a rejected trigger fetch is swallowed: still 202 processing, job recorded", async () => {
    vi.stubEnv("URL", "https://recoup.example.test");
    extractor.extractDocument.mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("network down"))));
    const res = await postExtract();
    expect(res.status).toBe(202);
    const { id, status } = await res.json();
    expect(status).toBe("processing");
    expect((await getExtraction(id))?.status).toBe("processing");
  });

  it("with URL unset: fetch is never called and the job is still recorded", async () => {
    vi.stubEnv("URL", "");
    const fetchMock = vi.fn(async () => new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await postExtract();
    expect(res.status).toBe(202);
    const { id } = await res.json();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await getExtraction(id)).toBeDefined();
    expect(await getStore().getBytes(`upload/${id}`)).toBeDefined();
  });

  it("fixture mode never calls fetch", async () => {
    setDataSource(undefined);
    vi.stubEnv("URL", "https://recoup.example.test");
    const fetchMock = vi.fn(async () => new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await postExtract()).status).toBe(202);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// ---------- (e) m3: failed extraction leaks no document text ----------
describe("(e) failed extraction does not leak document text", () => {
  const CANARY = "CANARY-LEASE-TEXT-9f3a-unit 4B rent $2,500";
  beforeEach(() => setDataSource("live"));

  it("keeps the canary out of the job, the stored record, the GET response and every log line", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    extractor.extractDocument.mockRejectedValue(new Error(`schema mismatch near "${CANARY}"`));
    const job = await newUpload();
    const result = await runExtraction(job.id);

    expect(result.status).toBe("failed");
    expect(JSON.stringify(result)).not.toContain("CANARY");
    expect(JSON.stringify(await getStore().get(`extracted/${job.id}`))).not.toContain("CANARY");
    expect(await (await getDoc(job.id)).text()).not.toContain("CANARY");
    const logged = spies.flatMap((s) => s.mock.calls).map((args) => args.map((a) => (a instanceof Error ? `${a.name}${a.message}${a.stack}` : String(a))).join(" "));
    expect(logged.join("\n")).not.toContain("CANARY");
  });

  it("still gives the client a fixed, non-empty error string", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    extractor.extractDocument.mockRejectedValue(new Error(CANARY));
    const job = await newUpload();
    const result = await runExtraction(job.id);
    expect(typeof result.error).toBe("string");
    expect(result.error?.length).toBeGreaterThan(0);
  });
});
