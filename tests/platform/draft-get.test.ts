// T16: GET /api/inquiries/draft/[id] returns the stored InquiryDraft (including follow-up drafts `<threadId>-f1`).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InquiryDraft } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";
import { InquiryDraftSchema } from "../../lib/schemas";
import { getStore } from "../../lib/store";
import { POST as draftPOST } from "../../app/api/inquiries/draft/route";

// Let the draft route work under ?fixture=clean too (the real runAudit stub has no findings for the clean snapshot).
vi.mock("../../lib/detect", async () => {
  const { loadFixture: load } = await import("../../lib/fixtures");
  return { runAudit: () => load("demo.audit"), compareRenewal: () => load("renewal.demo").expected };
});

const DEMO_TO = "renter-demo@example.com";
// An uncovered finding: the rent finding has an open demo thread under ?fixture=issues, so drafting it is a 409.
const FINDING = "f-2026-12-duplicate-charge";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as any;
const createDraft = (fixture: string) =>
  draftPOST(
    new Request(`http://test/api/inquiries/draft?fixture=${fixture}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ findingIds: [FINDING] }),
    }),
  );

// The GET route is built for T16; import lazily through a variable so a missing route fails these tests, not typecheck.
const getDraft = async (id: string, fixture?: string) => {
  const routePath = "../../app/api/inquiries/draft/[id]/route";
  const { GET } = (await import(/* @vite-ignore */ routePath)) as {
    GET: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  };
  const qs = fixture ? `?fixture=${fixture}` : "";
  return GET(new Request(`http://test/api/inquiries/draft/${id}${qs}`), ctx(id));
};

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
  await clearStore();
});
afterEach(async () => {
  vi.restoreAllMocks(); // spies on the shared store must not leak calls into the next test
  await clearStore();
  vi.unstubAllEnvs();
  setDataSource(saved);
});

describe("fixture mode", () => {
  beforeEach(() => setDataSource(undefined));

  it("returns the draft that POST /api/inquiries/draft stored, schema-valid, with the demo recipient", async () => {
    const created: InquiryDraft = await (await createDraft("issues")).json();
    const res = await getDraft(created.id, "issues");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(InquiryDraftSchema.safeParse(body).success).toBe(true);
    expect(body).toEqual(created);
    expect(body.to).toBe(DEMO_TO);
  });

  it("unknown id: 404 draft_not_found", async () => {
    const res = await getDraft("draft-does-not-exist", "issues");
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe("draft_not_found");
  });

  it("a fixture draft id that was never created is not served from the fixture", async () => {
    expect((await getDraft(loadFixture("demo.draft").id, "issues")).status).toBe(404);
  });

  it("a draft created under ?fixture=issues is not visible under ?fixture=clean", async () => {
    const created: InquiryDraft = await (await createDraft("issues")).json();
    expect((await getDraft(created.id, "issues")).status).toBe(200);
    const res = await getDraft(created.id, "clean");
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe("draft_not_found");
  });

  it("a draft created under ?fixture=clean is not visible under ?fixture=issues", async () => {
    const created: InquiryDraft = await (await createDraft("clean")).json();
    expect((await getDraft(created.id, "clean")).status).toBe(200);
    expect((await getDraft(created.id, "issues")).status).toBe(404);
  });
});

describe("live and upload mode (no fixture scoping), follow-up drafts", () => {
  const followup = (): InquiryDraft => ({
    ...loadFixture("demo.draft"),
    id: "7c9e6679-7425-40de-944b-e07fc1f90ae7-f1",
    subject: "Following up: December charges",
    to: DEMO_TO,
  });

  it.each(["live", "upload"])("DATA_SOURCE=%s serves the follow-up draft stored by runFollowups as <threadId>-f1", async (ds) => {
    setDataSource(ds);
    await getStore().set(`draft/${followup().id}`, followup());
    for (const fixture of [undefined, "issues", "clean"]) {
      const res = await getDraft(followup().id, fixture);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(followup());
    }
  });

  it("live mode: unknown id is 404 draft_not_found", async () => {
    setDataSource("live");
    const res = await getDraft("7c9e6679-7425-40de-944b-e07fc1f90ae7-f1");
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe("draft_not_found");
  });
});

describe("invalid ids", () => {
  const bad = ["../secrets", "a/b", "..%2F..%2Fsnapshot%2Fdemo", "draft/abc", "x".repeat(300), "id with spaces", "id.with.dots", "id;drop", ""];

  it.each(bad)("GET draft id %j is 400 or 404 and never touches the store", async (id) => {
    setDataSource(undefined);
    const store = getStore();
    const calls = [vi.spyOn(store, "get"), vi.spyOn(store, "getBytes"), vi.spyOn(store, "list")];
    calls.forEach((c) => c.mockClear()); // measure only the request under test
    const res = await getDraft(id, "issues");
    expect([400, 404]).toContain(res.status);
    expect(calls.flatMap((s) => s.mock.calls)).toEqual([]);
  });

  it("accepts the id shapes the system generates (fixture draft ids and <threadId>-f1)", async () => {
    setDataSource("live");
    for (const id of ["draft-2026-12-rent", "inq-2026-12-rent-f1", "7c9e6679-7425-40de-944b-e07fc1f90ae7-f1"]) {
      await getStore().set(`draft/${id}`, { ...loadFixture("demo.draft"), id, to: DEMO_TO });
      expect((await getDraft(id)).status).toBe(200);
    }
  });
});
