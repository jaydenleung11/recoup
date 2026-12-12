// T14: demo-honesty. In fixture mode, threads created or changed under one fixture never show under another.
// Live mode (DATA_SOURCE=live|upload) is unchanged: stored threads show whatever ?fixture says.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InquiryDraft, InquiryThread } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";
import { saveDraft } from "../../lib/platform/inquiries";
import { getStore } from "../../lib/store";
import { GET as dashboardGET } from "../../app/api/dashboard/route";
import { GET as listGET } from "../../app/api/inquiries/route";
import { GET as threadGET } from "../../app/api/inquiries/[id]/route";
import { POST as approvePOST } from "../../app/api/inquiries/[id]/approve/route";
import { PATCH as statusPATCH } from "../../app/api/inquiries/[id]/status/route";

const DEMO_TO = "renter-demo@example.com";
const DEMO_THREAD = "inq-2026-12-late-fee"; // fixture thread, under_review, only exists under ?fixture=issues
// Drafts for an uncovered finding (the duplicate amenity charge): the rent finding already has an open demo thread,
// and one open inquiry per finding is the dedupe rule, so the dashboard would not count a second thread for it.
const draft = (): InquiryDraft => ({ ...loadFixture("demo.draft"), findingIds: ["f-2026-12-duplicate-charge"] });
const usd = (cents: number) => ({ cents, currency: "USD" as const });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as any;
const url = (path: string, fixture: string) => `http://test${path}?fixture=${fixture}`;

const dashboard = async (fixture: string) => (await dashboardGET(new Request(url("/api/dashboard", fixture)))).json();
const list = async (fixture: string) => (await listGET(new Request(url("/api/inquiries", fixture)))).json() as Promise<InquiryThread[]>;
const one = (id: string, fixture: string) => threadGET(new Request(url(`/api/inquiries/${id}`, fixture)), ctx(id));
const patch = (id: string, fixture: string, body: unknown) =>
  statusPATCH(
    new Request(url(`/api/inquiries/${id}/status`, fixture), {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    ctx(id),
  );
const approve = async (fixture: string) => {
  await saveDraft(draft(), fixture); // stored under the fixture the request will use (fixture routes never read plain keys)
  return approvePOST(
    new Request(url(`/api/inquiries/${draft().id}/approve`, fixture), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: DEMO_TO, subject: draft().subject, body: draft().body }),
    }),
    ctx(draft().id),
  );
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
  vi.stubEnv("DEMO_RECIPIENT", DEMO_TO);
  vi.stubEnv("ALLOW_REAL_RECIPIENTS", "false");
  for (const k of ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"]) vi.stubEnv(k, ""); // mailto: never sends
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
  setDataSource(savedDataSource);
});

describe.each([
  ["DATA_SOURCE unset", undefined],
  ["DATA_SOURCE=fixture", "fixture"],
])("fixture mode (%s)", (_label, dataSource) => {
  beforeEach(() => setDataSource(dataSource));

  describe("a demo thread changed under ?fixture=issues (the QA repro)", () => {
    beforeEach(async () => {
      const res = await patch(DEMO_THREAD, "issues", { status: "resolved", recovered: usd(5000) });
      expect(res.status).toBe(200);
    });

    it("shows under issues: confirmed $230, one fewer active inquiry", async () => {
      const d = await dashboard("issues");
      expect(d.confirmedSavings).toEqual(usd(23000));
      expect(d.activeInquiries).toBe(1);
      expect((await (await one(DEMO_THREAD, "issues")).json()).status).toBe("resolved");
    });

    it("?fixture=clean dashboard still deep-equals clean.dashboard.json", async () => {
      expect(await dashboard("clean")).toEqual(loadFixture("clean.dashboard"));
    });

    it("?fixture=clean lists no inquiries", async () => {
      expect(await list("clean")).toEqual([]);
    });

    it("?fixture=clean GET /api/inquiries/:id is 404 for that thread", async () => {
      const res = await one(DEMO_THREAD, "clean");
      expect(res.status).toBe(404);
      expect((await res.json()).code).toBe("inquiry_not_found");
    });
  });

  describe("a change attempted under ?fixture=clean", () => {
    it("cannot touch a demo thread: 404, and issues is unaffected", async () => {
      const res = await patch(DEMO_THREAD, "clean", { status: "resolved", recovered: usd(5000) });
      expect(res.status).toBe(404);
      expect(await dashboard("issues")).toEqual(loadFixture("demo.dashboard"));
      expect(await dashboard("clean")).toEqual(loadFixture("clean.dashboard"));
    });
  });

  describe("a thread created under ?fixture=issues", () => {
    beforeEach(async () => {
      expect((await approve("issues")).status).toBe(200);
    });

    it("is listed and fetchable under issues", async () => {
      expect((await list("issues")).map((t) => t.id)).toContain(draft().id);
      expect((await one(draft().id, "issues")).status).toBe(200);
      expect((await dashboard("issues")).activeInquiries).toBe(3);
    });

    it("never appears under clean (list, :id, dashboard)", async () => {
      expect(await list("clean")).toEqual([]);
      expect((await one(draft().id, "clean")).status).toBe(404);
      expect(await dashboard("clean")).toEqual(loadFixture("clean.dashboard"));
    });
  });

  describe("a thread created under ?fixture=clean", () => {
    beforeEach(async () => {
      expect((await approve("clean")).status).toBe(200);
    });

    it("is listed and fetchable under clean, with no demo threads alongside", async () => {
      expect((await list("clean")).map((t) => t.id)).toEqual([draft().id]);
      expect((await one(draft().id, "clean")).status).toBe(200);
      expect((await dashboard("clean")).activeInquiries).toBe(1);
    });

    it("can be resolved under clean and counts there", async () => {
      const res = await patch(draft().id, "clean", { status: "resolved", recovered: usd(3000) });
      expect(res.status).toBe(200);
      const d = await dashboard("clean");
      expect(d.confirmedSavings).toEqual(usd(3000));
      expect(d.activeInquiries).toBe(0);
    });

    it("never appears under issues (list, :id, dashboard)", async () => {
      expect((await list("issues")).map((t) => t.id)).not.toContain(draft().id);
      expect((await one(draft().id, "issues")).status).toBe(404);
      expect(await dashboard("issues")).toEqual(loadFixture("demo.dashboard"));
    });
  });

  it("the issues list is the demo threads when nothing was changed", async () => {
    expect(await list("issues")).toEqual(loadFixture("demo.inquiries"));
  });
});

describe.each(["live", "upload"])("DATA_SOURCE=%s (unchanged: stored threads show)", (dataSource) => {
  beforeEach(() => setDataSource(dataSource));

  const stored = (): InquiryThread => ({
    id: "inq-live-1",
    findingIds: ["f-x"],
    status: "sent",
    to: DEMO_TO,
    subject: "Clarification",
    events: [{ at: "2026-12-07T15:00:00Z", type: "sent", summary: "sent" }],
  });

  it.each(["issues", "clean"])("a stored thread is listed under ?fixture=%s", async (fixture) => {
    await getStore().set("thread/inq-live-1", stored());
    expect((await list(fixture)).map((t) => t.id)).toContain("inq-live-1");
  });

  it.each(["issues", "clean"])("a stored thread is fetchable under ?fixture=%s", async (fixture) => {
    await getStore().set("thread/inq-live-1", stored());
    const res = await one("inq-live-1", fixture);
    expect(res.status).toBe(200);
    expect((await res.json()).id).toBe("inq-live-1");
  });

  it("a status change made under one ?fixture value is visible under the other", async () => {
    await getStore().set("thread/inq-live-1", stored());
    const res = await patch("inq-live-1", "issues", { status: "resolved", recovered: usd(1200) });
    expect(res.status).toBe(200);
    const seen = (await list("clean")).find((t) => t.id === "inq-live-1");
    expect(seen?.status).toBe("resolved");
    expect(seen?.recovered).toEqual(usd(1200));
  });
});
