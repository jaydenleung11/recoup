// Draft ids are unique per draft: `<fixtureDraftId>-<8 hex>`. Two drafts never overwrite or affect each other.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InquiryDraft } from "../../lib/contracts";
import { getDraft, listThreads } from "../../lib/platform/inquiries";
import { getStore } from "../../lib/store";
import { POST as draftPOST } from "../../app/api/inquiries/draft/route";
import { POST as approvePOST } from "../../app/api/inquiries/[id]/approve/route";

const DEMO_TO = "renter-demo@example.com";
const DUPLICATE = "f-2026-12-duplicate-charge";
const UNEXPLAINED = "f-2026-12-unexplained-fee";
// The base id is whatever draftInquiry returns (the stub's fixture id, or Lane 3's real one); the route appends -<8 hex>.
const generated = vi.hoisted(() => ({ baseIds: [] as string[] }));
vi.mock("../../lib/explain", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/explain")>();
  return {
    ...actual,
    draftInquiry: async (...args: Parameters<typeof actual.draftInquiry>) => {
      const d = await actual.draftInquiry(...args);
      generated.baseIds.push(d.id);
      return d;
    },
  };
});

const json = (url: string, body: unknown) =>
  new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as any;
const draft = async (...findingIds: string[]): Promise<InquiryDraft> => {
  const res = await draftPOST(json("http://test/api/inquiries/draft?fixture=issues", { findingIds }));
  expect(res.status).toBe(200);
  return res.json();
};
const approve = (d: InquiryDraft) =>
  approvePOST(json(`http://test/api/inquiries/${d.id}/approve?fixture=issues`, { to: DEMO_TO, subject: d.subject, body: d.body }), ctx(d.id));

const clearStore = async () => {
  const store = getStore();
  for (const key of await store.list("")) await store.delete(key);
};
const saved = process.env.DATA_SOURCE;

beforeEach(async () => {
  delete process.env.DATA_SOURCE; // fixture mode
  vi.stubEnv("RECOUP_STORE", "memory");
  vi.stubEnv("DEMO_RECIPIENT", DEMO_TO);
  vi.stubEnv("ALLOW_REAL_RECIPIENTS", "false");
  for (const k of ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"]) vi.stubEnv(k, ""); // mailto: never sends
  generated.baseIds.length = 0;
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
  if (saved === undefined) delete process.env.DATA_SOURCE;
  else process.env.DATA_SOURCE = saved;
});

describe("unique draft ids", () => {
  it("ids look like <fixtureId>-<8 hex>", async () => {
    const d = await draft(DUPLICATE);
    expect(generated.baseIds).toHaveLength(1);
    expect(d.id).toMatch(/^[A-Za-z0-9-]+-[0-9a-f]{8}$/);
    expect(d.id.startsWith(`${generated.baseIds[0]}-`)).toBe(true);
    expect(d.id.slice(generated.baseIds[0].length + 1)).toMatch(/^[0-9a-f]{8}$/);
  });

  it("two drafts for different findings get different ids, and both stay fetchable", async () => {
    const a = await draft(DUPLICATE);
    const b = await draft(UNEXPLAINED);
    expect(a.id).not.toBe(b.id);
    expect(a.findingIds).toEqual([DUPLICATE]);
    expect(b.findingIds).toEqual([UNEXPLAINED]);
    expect(await getDraft(a.id, "issues")).toEqual(a);
    expect(await getDraft(b.id, "issues")).toEqual(b);
  });

  it("drafting the same finding twice makes two drafts; the first is not overwritten", async () => {
    const first = await draft(DUPLICATE);
    const second = await draft(DUPLICATE);
    expect(second.id).not.toBe(first.id);
    expect(await getDraft(first.id, "issues")).toEqual(first);
    expect(await getDraft(second.id, "issues")).toEqual(second);
  });

  it("approving one draft does not touch the other", async () => {
    const a = await draft(DUPLICATE);
    const b = await draft(UNEXPLAINED);
    const res = await approve(a);
    expect(res.status).toBe(200);
    expect((await res.json()).id).toBe(a.id);

    expect(await getDraft(b.id, "issues")).toEqual(b); // draft unchanged
    const store = getStore();
    const keys = await store.list("");
    expect(keys.filter((k) => k.startsWith("approval/")).every((k) => k.endsWith(a.id))).toBe(true);
    expect(keys.filter((k) => k.startsWith("thread/")).every((k) => k.endsWith(a.id))).toBe(true);
    const ids = (await listThreads("issues")).map((t) => t.id);
    expect(ids).toContain(a.id);
    expect(ids).not.toContain(b.id);
  });

  it("each draft can then be approved independently, each into its own thread", async () => {
    const a = await draft(DUPLICATE);
    const b = await draft(UNEXPLAINED);
    const ta = await (await approve(a)).json();
    const tb = await (await approve(b)).json();
    expect(ta.id).toBe(a.id);
    expect(tb.id).toBe(b.id);
    expect(ta.findingIds).toEqual([DUPLICATE]);
    expect(tb.findingIds).toEqual([UNEXPLAINED]);
  });
});
