// T18: R-API2 minors. S2 id validation on every :id route, S1 plain keys invisible to fixture routes,
// double approval for one finding (409 inquiry_exists, one send), fixture-made extraction jobs never reach upload mode.
//
// Proposed for the extraction leak: createUpload records `source: dataSource()` ("fixture" | "live" | "upload") on the
// upload-meta/<id> record; listDoneDocuments skips jobs whose source is "fixture". A record with NO source (older
// uploads, and the raw seeds in upload-snapshot.test.ts) stays usable. Tests below assert behaviour only, not the field name.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtractedDocument, InquiryDraft, InquiryThread } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";
import { getSnapshotFor } from "../../lib/http";
import { getDraft, getThread, saveDraft } from "../../lib/platform/inquiries";
import { createUpload, runExtraction } from "../../lib/platform/uploads";
import { getStore } from "../../lib/store";

const mailer = vi.hoisted(() => ({
  send: vi.fn(async (_m: { to: string; subject: string; body: string; threadId?: string }) => ({
    messageId: "msg-1",
    threadId: "gmail-new-1",
  })),
}));
vi.mock("../../lib/platform/mailer", () => ({
  getMailer: () => ({ send: mailer.send, readThread: vi.fn(async () => []) }),
  mailerKind: () => "gmail" as const,
  allowedRecipient: (to: string) =>
    process.env.ALLOW_REAL_RECIPIENTS === "true" ||
    to.trim().toLowerCase() === (process.env.DEMO_RECIPIENT ?? "").trim().toLowerCase(),
  mailtoLink: (m: { to: string }) => `mailto:${m.to}`,
}));
const extractor = vi.hoisted(() => ({ extractDocument: vi.fn() }));
vi.mock("../../lib/extract", () => ({ extractDocument: extractor.extractDocument }));

import { GET as listGET } from "../../app/api/inquiries/route";
import { GET as threadGET } from "../../app/api/inquiries/[id]/route";
import { POST as approvePOST } from "../../app/api/inquiries/[id]/approve/route";
import { PATCH as statusPATCH } from "../../app/api/inquiries/[id]/status/route";
import { POST as draftPOST } from "../../app/api/inquiries/draft/route";
import { GET as draftGET } from "../../app/api/inquiries/draft/[id]/route";
import { GET as dashboardGET } from "../../app/api/dashboard/route";
import { POST as extractPOST } from "../../app/api/documents/extract/route";
import { GET as docGET } from "../../app/api/documents/[id]/route";

const DEMO_TO = "renter-demo@example.com";
const DUPLICATE = "f-2026-12-duplicate-charge"; // uncovered by any demo thread
const usd = (cents: number) => ({ cents, currency: "USD" as const });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as any;
const jsonReq = (url: string, method: string, body: unknown) =>
  new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const U = (path: string, fixture: string) => `http://test${path}?fixture=${fixture}`;

const callGetThread = (id: string, fx: string) => threadGET(new Request(U(`/api/inquiries/${id}`, fx)), ctx(id));
const callApprove = (id: string, fx: string, p = { to: DEMO_TO, subject: "s", body: "b" }) =>
  approvePOST(jsonReq(U(`/api/inquiries/${id}/approve`, fx), "POST", p), ctx(id));
const callStatus = (id: string, fx: string) =>
  statusPATCH(jsonReq(U(`/api/inquiries/${id}/status`, fx), "PATCH", { status: "closed" }), ctx(id));
const callGetDraft = (id: string, fx: string) => draftGET(new Request(U(`/api/inquiries/draft/${id}`, fx)), ctx(id));
const callGetDoc = (id: string) => docGET(new Request(`http://test/api/documents/${id}`), ctx(id));
const list = async (fx: string) => (await listGET(new Request(U("/api/inquiries", fx)))).json() as Promise<InquiryThread[]>;
const dashboard = async (fx: string) => (await dashboardGET(new Request(U("/api/dashboard", fx)))).json();

const clearStore = async () => {
  const store = getStore();
  for (const key of await store.list("")) await store.delete(key);
};
const saved = process.env.DATA_SOURCE;
const setDataSource = (v: string | undefined) => {
  if (v === undefined) delete process.env.DATA_SOURCE;
  else process.env.DATA_SOURCE = v;
};

beforeEach(async () => {
  vi.stubEnv("RECOUP_STORE", "memory");
  vi.stubEnv("DEMO_RECIPIENT", DEMO_TO);
  vi.stubEnv("ALLOW_REAL_RECIPIENTS", "false");
  vi.stubEnv("URL", "");
  mailer.send.mockClear();
  extractor.extractDocument.mockReset();
  await clearStore();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await clearStore();
  vi.unstubAllEnvs();
  setDataSource(saved);
});

const thread = (id: string, over: Partial<InquiryThread> = {}): InquiryThread => ({
  id,
  findingIds: ["f-x"],
  status: "awaiting_response",
  to: DEMO_TO,
  subject: "Clarification",
  events: [{ at: "2026-12-07T15:00:00Z", type: "sent", summary: "sent" }],
  ...over,
});
const planDraft = (id: string): InquiryDraft => ({ ...loadFixture("demo.draft"), id, to: DEMO_TO, findingIds: [DUPLICATE] });

// ---------- S2: crafted ids ----------
describe("S2: every :id route rejects ids outside the generated formats before any store access", () => {
  const BAD = ["issues/abc", "../x", "a/b", "..", "a..b", "a%2Fb", "id with space", "id;drop", "x".repeat(101), "a\\b", ""];
  const routes: [string, (id: string) => Promise<Response>][] = [
    ["GET /api/inquiries/:id", (id) => callGetThread(id, "clean")],
    ["POST /api/inquiries/:id/approve", (id) => callApprove(id, "clean")],
    ["PATCH /api/inquiries/:id/status", (id) => callStatus(id, "clean")],
    ["GET /api/inquiries/draft/:id", (id) => callGetDraft(id, "clean")],
    ["GET /api/documents/:id", (id) => callGetDoc(id)],
  ];

  beforeEach(() => setDataSource(undefined));

  describe.each(routes)("%s", (_name, call) => {
    it.each(BAD)("id %j is 400/404 with zero store access", async (id) => {
      const store = getStore();
      const spies = (["get", "set", "list", "delete", "getBytes", "setBytes"] as const).map((m) => vi.spyOn(store, m));
      spies.forEach((s) => s.mockClear());
      const res = await call(id);
      expect([400, 404]).toContain(res.status);
      expect(spies.flatMap((s) => s.mock.calls)).toEqual([]);
    });
  });

  it("a crafted id cannot read another scope's thread: issues/<id> under ?fixture=clean", async () => {
    const t = thread("abc");
    await getStore().set("thread/issues/abc", t);
    const res = await callGetThread("issues/abc", "clean");
    expect([400, 404]).toContain(res.status);
  });

  it("a crafted id cannot write another scope's thread via PATCH status", async () => {
    const t = thread("abc");
    await getStore().set("thread/issues/abc", t);
    const res = await callStatus("issues/abc", "clean");
    expect([400, 404]).toContain(res.status);
    expect(await getStore().get("thread/issues/abc")).toEqual(t);
  });

  it("a crafted id cannot approve another scope's draft or write an approval", async () => {
    await getStore().set("draft/issues/abc", planDraft("abc"));
    const res = await callApprove("issues/abc", "clean");
    expect([400, 404]).toContain(res.status);
    expect((await getStore().list("")).filter((k) => k.startsWith("approval/") || k.startsWith("thread/"))).toEqual([]);
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it("generated id shapes still work", async () => {
    expect((await callGetThread("inq-2026-12-rent", "issues")).status).toBe(200); // demo thread
    const t = thread("inq-0a1b2c3d-4e5f-6789-abcd-ef0123456789");
    await getStore().set(`thread/issues/${t.id}`, t);
    expect((await callGetThread(t.id, "issues")).status).toBe(200);
    const job = await getSnapshotLessJobId();
    expect((await callGetDoc(job)).status).toBe(200);
  });
});

async function getSnapshotLessJobId(): Promise<string> {
  const fd = new FormData();
  fd.set("file", new File([new TextEncoder().encode("%PDF-1.4\n")], "lease.pdf", { type: "application/pdf" }));
  fd.set("kind", "lease");
  const res = await extractPOST(new Request("http://test/api/documents/extract", { method: "POST", body: fd }));
  return (await res.json()).id;
}

// ---------- S1: plain keys ----------
describe("S1: in fixture mode an unscoped plain-key record is invisible to every route", () => {
  beforeEach(() => setDataSource(undefined));

  const seedPlain = async () => {
    await getStore().set("thread/inq-plain-1", thread("inq-plain-1", { findingIds: ["f-2026-12-duplicate-charge"] }));
    await saveDraft(planDraft("draft-plain-1")); // no scope -> plain key draft/<id>
  };

  it.each(["issues", "clean"])("GET /api/inquiries/:id and the list under ?fixture=%s do not show a plain thread", async (fx) => {
    await seedPlain();
    expect((await callGetThread("inq-plain-1", fx)).status).toBe(404);
    expect((await list(fx)).map((t) => t.id)).not.toContain("inq-plain-1");
  });

  it("the lists are exactly the fixture state (issues: demo threads, clean: empty)", async () => {
    await seedPlain();
    expect(await list("issues")).toEqual(loadFixture("demo.inquiries"));
    expect(await list("clean")).toEqual([]);
  });

  it.each(["issues", "clean"])("the dashboard under ?fixture=%s ignores a plain thread", async (fx) => {
    await seedPlain();
    expect(await dashboard(fx)).toEqual(loadFixture(fx === "issues" ? "demo.dashboard" : "clean.dashboard"));
  });

  it.each(["issues", "clean"])("GET /api/inquiries/draft/:id under ?fixture=%s does not show a plain draft", async (fx) => {
    await seedPlain();
    const res = await callGetDraft("draft-plain-1", fx);
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe("draft_not_found");
  });

  it.each(["issues", "clean"])("approve under ?fixture=%s cannot use a plain draft (404, nothing sent)", async (fx) => {
    await seedPlain();
    const res = await callApprove("draft-plain-1", fx);
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe("draft_not_found");
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it.each(["issues", "clean"])("PATCH status under ?fixture=%s cannot change a plain thread", async (fx) => {
    await seedPlain();
    const before = await getStore().get("thread/inq-plain-1");
    const res = await callStatus("inq-plain-1", fx);
    expect(res.status).toBe(404);
    expect(await getStore().get("thread/inq-plain-1")).toEqual(before);
  });

  it("a plain approval record is not read as 'already sent' for a scoped draft", async () => {
    await getStore().set("draft/issues/draft-s-1", planDraft("draft-s-1"));
    await getStore().set("approval/draft-s-1", { hash: "deadbeef", at: "2026-12-01T00:00:00Z", to: DEMO_TO, subject: "x", sentAt: "2026-12-01T00:00:00Z" });
    const res = await callApprove("draft-s-1", "issues");
    expect(res.status).toBe(200);
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });

  it("scope-less library callers (explicit scope \"\") can still read plain records", async () => {
    await seedPlain();
    expect((await getThread("inq-plain-1", ""))?.id).toBe("inq-plain-1");
    expect((await getDraft("draft-plain-1", ""))?.id).toBe("draft-plain-1");
  });

  it("live mode is unchanged: plain records are the live records", async () => {
    setDataSource("live");
    await seedPlain();
    expect((await callGetThread("inq-plain-1", "issues")).status).toBe(200);
    expect((await callGetDraft("draft-plain-1", "clean")).status).toBe(200);
  });
});

// ---------- double approval ----------
describe("two approved drafts for one finding never both send", () => {
  beforeEach(() => {
    setDataSource(undefined);
    for (const k of ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"]) vi.stubEnv(k, "x"); // gmail path: sends
  });

  const draftFor = async (): Promise<InquiryDraft> => {
    const res = await draftPOST(jsonReq(U("/api/inquiries/draft", "issues"), "POST", { findingIds: [DUPLICATE] }));
    expect(res.status).toBe(200);
    return res.json();
  };
  const approve = (d: InquiryDraft) => callApprove(d.id, "issues", { to: DEMO_TO, subject: d.subject, body: d.body });

  it("the second approve is 409 inquiry_exists and the mailer is called once", async () => {
    const a = await draftFor();
    const b = await draftFor(); // both drafted before any thread exists, so both pass the draft-time check
    expect(a.id).not.toBe(b.id);
    expect((await approve(a)).status).toBe(200);
    const second = await approve(b);
    expect(second.status).toBe(409);
    const body = await second.json();
    expect(body.code).toBe("inquiry_exists");
    expect(JSON.stringify(body)).toContain(a.id);
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });

  it("the rejected approve leaves no thread or approval behind", async () => {
    const a = await draftFor();
    const b = await draftFor();
    await approve(a);
    await approve(b);
    const keys = await getStore().list("");
    expect(keys.some((k) => k.endsWith(b.id) && (k.startsWith("thread/") || k.startsWith("approval/")))).toBe(false);
    expect((await list("issues")).map((t) => t.id)).not.toContain(b.id);
  });

  it("re-approving the SAME draft is still idempotent (200, one send)", async () => {
    const a = await draftFor();
    expect((await approve(a)).status).toBe(200);
    expect((await approve(a)).status).toBe(200);
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });

  it("once the first thread is terminal, the other draft can be approved and sent", async () => {
    const a = await draftFor();
    const b = await draftFor();
    await approve(a);
    expect((await callStatusTo(a.id, "resolved")).status).toBe(200);
    expect((await approve(b)).status).toBe(200);
    expect(mailer.send).toHaveBeenCalledTimes(2);
  });

  it("a draft for a different finding is unaffected", async () => {
    const a = await draftFor();
    await approve(a);
    const other = await draftPOST(jsonReq(U("/api/inquiries/draft", "issues"), "POST", { findingIds: ["f-2026-12-unexplained-fee"] }));
    const d: InquiryDraft = await other.json();
    expect((await approve(d)).status).toBe(200);
    expect(mailer.send).toHaveBeenCalledTimes(2);
  });
});
const callStatusTo = (id: string, status: string) =>
  statusPATCH(jsonReq(U(`/api/inquiries/${id}/status`, "issues"), "PATCH", { status, recovered: usd(100) }), ctx(id));

// ---------- extraction leak ----------
describe("extraction jobs made in fixture mode never appear in the upload-mode snapshot", () => {
  const pdf = () => {
    const b = new Uint8Array(64);
    b.set(new TextEncoder().encode("%PDF-1.4\n"));
    return b;
  };
  const upload = async (kind: "lease" | "invoice") => {
    const fd = new FormData();
    fd.set("file", new File([pdf() as BlobPart], `${kind}.pdf`, { type: "application/pdf" }));
    fd.set("kind", kind);
    const res = await extractPOST(new Request("http://test/api/documents/extract", { method: "POST", body: fd }));
    expect(res.status).toBe(202);
    return (await res.json()).id as string;
  };
  const snapshotReq = () => new Request("http://test/api/audit");

  it.each([undefined, "fixture"])("DATA_SOURCE=%s uploads: done, but upload mode sees no lease (409 snapshot_incomplete)", async (ds) => {
    setDataSource(ds);
    const lease = await upload("lease");
    await upload("invoice");
    expect((await (await callGetDoc(lease)).json()).status).toBe("done"); // fixture-mode behaviour unchanged
    setDataSource("upload");
    await expect(getSnapshotFor(snapshotReq())).rejects.toMatchObject({ status: 409, code: "snapshot_incomplete" });
  });

  it("a real upload-mode lease is used and fixture-made invoices are not merged into it", async () => {
    setDataSource(undefined);
    await upload("lease");
    await upload("invoice");

    setDataSource("upload");
    const real: ExtractedDocument = { ...loadFixture("extract.lease"), fileName: "real.pdf", lease: { ...loadFixture("extract.lease").lease!, id: "lease-real", provenance: "uploaded_lease" } };
    extractor.extractDocument.mockResolvedValue(real);
    const job = await createUpload({ fileName: "real.pdf", mimeType: "application/pdf", bytes: pdf(), kind: "lease" });
    await runExtraction(job.id);

    const s = await getSnapshotFor(snapshotReq());
    expect(s.source).toBe("upload");
    expect(s.lease.id).toBe("lease-real");
    expect(s.invoices).toEqual([]);
  });

  it("jobs recorded without any mode (older uploads) stay usable in upload mode", async () => {
    setDataSource("upload");
    const id = "0a1b2c3d-4e5f-4789-8abc-def012345678";
    const doc = { ...loadFixture("extract.lease"), lease: { ...loadFixture("extract.lease").lease!, id: "lease-old", provenance: "uploaded_lease" as const } };
    await getStore().set(`upload-meta/${id}`, { fileName: "lease.pdf", mimeType: "application/pdf", kind: "lease" });
    await getStore().set(`extracted/${id}`, { id, status: "done", document: doc });
    expect((await getSnapshotFor(snapshotReq())).lease.id).toBe("lease-old");
  });
});

// ---------- failed threads ----------
describe("a thread in status failed does not block a new draft or count as active", () => {
  beforeEach(() => {
    setDataSource(undefined);
    for (const k of ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"]) vi.stubEnv(k, "x");
  });

  const draftFor = async (finding = DUPLICATE) => draftPOST(jsonReq(U("/api/inquiries/draft", "issues"), "POST", { findingIds: [finding] }));
  const approveOf = (d: InquiryDraft) => callApprove(d.id, "issues", { to: DEMO_TO, subject: d.subject, body: d.body });
  /** Draft + approve with a failing mailer: leaves a stored thread in status failed. */
  const failedThread = async () => {
    const d: InquiryDraft = await (await draftFor()).json();
    mailer.send.mockRejectedValueOnce(new Error("smtp down"));
    const res = await approveOf(d);
    expect(res.status).toBe(200);
    const t: InquiryThread = await res.json();
    expect(t.status).toBe("failed");
    return { d, t };
  };

  it("a new draft for the same finding is allowed (200, not 409 inquiry_exists)", async () => {
    await failedThread();
    const res = await draftFor();
    expect(res.status).toBe(200);
  });

  it("the same holds for a seeded failed thread", async () => {
    await getStore().set("thread/issues/inq-failed-1", thread("inq-failed-1", { status: "failed", findingIds: [DUPLICATE] }));
    expect((await draftFor()).status).toBe(200);
  });

  it("the failed thread does not count in dashboard activeInquiries (still the demo 2)", async () => {
    await failedThread();
    expect((await dashboard("issues")).activeInquiries).toBe(2);
    expect(await dashboard("issues")).toEqual(loadFixture("demo.dashboard"));
  });

  it("a failed thread alongside an open one for another finding counts only the open one", async () => {
    await getStore().set("thread/issues/inq-failed-2", thread("inq-failed-2", { status: "failed", findingIds: [DUPLICATE] }));
    await getStore().set("thread/issues/inq-open-2", thread("inq-open-2", { status: "sent", findingIds: ["f-2026-12-unexplained-fee"] }));
    expect((await dashboard("issues")).activeInquiries).toBe(3);
  });

  it("another draft for the finding can be approved and sent while the first thread is failed", async () => {
    await failedThread();
    const b: InquiryDraft = await (await draftFor()).json();
    expect((await approveOf(b)).status).toBe(200);
    expect(mailer.send).toHaveBeenCalledTimes(2); // the failed attempt + this send
  });

  it("re-approving the same payload on the failed thread still retries and sends", async () => {
    const { d } = await failedThread();
    const retry = await approveOf(d);
    expect(retry.status).toBe(200);
    expect((await retry.json()).status).toBe("sent");
    expect(mailer.send).toHaveBeenCalledTimes(2);
  });

  it("once the retry has sent, the finding is covered again (new draft is 409)", async () => {
    const { d } = await failedThread();
    await approveOf(d);
    expect((await draftFor()).status).toBe(409);
  });
});
