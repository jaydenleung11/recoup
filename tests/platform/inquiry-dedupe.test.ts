// T14b: one open inquiry per finding. Drafting for a finding already covered by a non-terminal thread -> 409 inquiry_exists.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InquiryDraft, InquiryStatus, InquiryThread } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";
import { deriveDashboard } from "../../lib/platform/dashboard";
import { getStore } from "../../lib/store";
import { POST as draftPOST } from "../../app/api/inquiries/draft/route";
import { POST as approvePOST } from "../../app/api/inquiries/[id]/approve/route";
import { PATCH as statusPATCH } from "../../app/api/inquiries/[id]/status/route";

const DEMO_TO = "renter-demo@example.com";
const LATE_FEE = "f-2026-12-late-fee-on-time"; // covered by fixture thread inq-2026-12-late-fee (under_review)
const LATE_FEE_THREAD = "inq-2026-12-late-fee";
const RENT = "f-2026-12-rent-mismatch"; // covered by fixture thread inq-2026-12-rent (awaiting_response)
const RENT_THREAD = "inq-2026-12-rent";
const DUPLICATE = "f-2026-12-duplicate-charge"; // the duplicate amenity charge: no thread covers it

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as any;
const json = (url: string, method: string, body: unknown) =>
  new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const draft = (findingIds: string[]) => draftPOST(json("http://test/api/inquiries/draft?fixture=issues", "POST", { findingIds }));
const setStatus = (id: string, status: InquiryStatus, recovered?: number) =>
  statusPATCH(
    json(`http://test/api/inquiries/${id}/status?fixture=issues`, "PATCH", {
      status,
      ...(recovered === undefined ? {} : { recovered: { cents: recovered, currency: "USD" } }),
    }),
    ctx(id),
  );
const approve = (d: InquiryDraft) =>
  approvePOST(
    json(`http://test/api/inquiries/${d.id}/approve?fixture=issues`, "POST", { to: DEMO_TO, subject: d.subject, body: d.body }),
    ctx(d.id),
  );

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
  for (const k of ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"]) vi.stubEnv(k, "");
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
  if (saved === undefined) delete process.env.DATA_SOURCE;
  else process.env.DATA_SOURCE = saved;
});

describe("POST /api/inquiries/draft with a finding already covered", () => {
  it("409 inquiry_exists for a finding covered by a fixture thread, naming that thread", async () => {
    const res = await draft([LATE_FEE]);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe("inquiry_exists");
    expect(JSON.stringify(body)).toContain(LATE_FEE_THREAD);
  });

  it("409 for the rent finding too, naming its own thread", async () => {
    const res = await draft([RENT]);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe("inquiry_exists");
    expect(JSON.stringify(body)).toContain(RENT_THREAD);
  });

  it("409 when ANY requested finding is covered", async () => {
    const res = await draft([DUPLICATE, LATE_FEE]);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("inquiry_exists");
  });

  it("an uncovered finding (the duplicate amenity charge) can still be drafted", async () => {
    const res = await draft([DUPLICATE]);
    expect(res.status).toBe(200);
    expect((await res.json()).findingIds).toEqual([DUPLICATE]);
  });

  it("a covering thread that is resolved no longer blocks a new draft", async () => {
    expect((await draft([LATE_FEE])).status).toBe(409);
    expect((await setStatus(LATE_FEE_THREAD, "resolved", 5000)).status).toBe(200);
    expect((await draft([LATE_FEE])).status).toBe(200);
  });

  it("a covering thread that is closed no longer blocks a new draft", async () => {
    expect((await setStatus(LATE_FEE_THREAD, "closed")).status).toBe(200);
    expect((await draft([LATE_FEE])).status).toBe(200);
  });

  it("a stored thread blocks too: approve a draft, then drafting the same finding again is 409 naming it", async () => {
    const first = await draft([DUPLICATE]);
    expect(first.status).toBe(200);
    const d: InquiryDraft = await first.json();
    expect((await approve(d)).status).toBe(200);

    const again = await draft([DUPLICATE]);
    expect(again.status).toBe(409);
    const body = await again.json();
    expect(body.code).toBe("inquiry_exists");
    expect(JSON.stringify(body)).toContain(d.id);

    // ...until that thread is terminal.
    expect((await setStatus(d.id, "resolved", 4500)).status).toBe(200);
    expect((await draft([DUPLICATE])).status).toBe(200);
  });
});

describe("dashboard never counts two threads for one finding", () => {
  const audit = loadFixture("demo.audit");
  const snapshot = loadFixture("demo.snapshot");
  const thread = (id: string, findingIds: string[], status: InquiryStatus): InquiryThread => ({
    id,
    findingIds,
    status,
    to: DEMO_TO,
    subject: "Clarification",
    events: [{ at: "2026-12-08T10:00:00Z", type: "drafted", summary: "drafted" }],
  });
  const active = (ts: InquiryThread[]) => deriveDashboard(audit, snapshot, ts).activeInquiries;

  it("two open threads for the same finding count once", () => {
    const threads = [...loadFixture("demo.inquiries"), thread("dup-late-fee", [LATE_FEE], "approved")];
    expect(active(threads)).toBe(2);
  });

  it("an open thread for a different finding still adds one", () => {
    const threads = [...loadFixture("demo.inquiries"), thread("new-dup", [DUPLICATE], "approved")];
    expect(active(threads)).toBe(3);
  });

  it("two new open threads for one new finding add one, not two", () => {
    const threads = [
      ...loadFixture("demo.inquiries"),
      thread("new-a", [DUPLICATE], "approved"),
      thread("new-b", [DUPLICATE], "sent"),
    ];
    expect(active(threads)).toBe(3);
  });

  it("a resolved thread for a finding does not hide an open one for the same finding", () => {
    const threads = [thread("old", [LATE_FEE], "resolved"), thread("open", [LATE_FEE], "sent")];
    expect(active(threads)).toBe(1);
  });
});
