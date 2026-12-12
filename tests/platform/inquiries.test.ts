// N3: inquiry store, approval bound to a hash, send exactly once, threads and status.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InquiryDraft, InquiryThread } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";
import { getStore } from "../../lib/store";

const mailer = vi.hoisted(() => ({
  kind: "gmail" as "gmail" | "mailto",
  send: vi.fn(async () => ({ messageId: "msg-1", threadId: "gmail-thread-1" })),
}));

vi.mock("../../lib/platform/mailer", () => ({
  getMailer: () => ({ send: mailer.send, readThread: vi.fn(async () => []) }),
  mailerKind: () => mailer.kind,
  allowedRecipient: (to: string) =>
    process.env.ALLOW_REAL_RECIPIENTS === "true" ||
    to.trim().toLowerCase() === (process.env.DEMO_RECIPIENT ?? "").trim().toLowerCase(),
  mailtoLink: (m: { to: string; subject: string; body: string }) => `mailto:${m.to}`,
}));

import {
  approvalHash,
  approveAndSend,
  getDraft,
  getThread,
  listThreads,
  saveDraft,
  updateStatus,
} from "../../lib/platform/inquiries";
import { POST as draftPOST } from "../../app/api/inquiries/draft/route";
import { POST as approvePOST } from "../../app/api/inquiries/[id]/approve/route";
import { GET as listGET } from "../../app/api/inquiries/route";
import { GET as threadGET } from "../../app/api/inquiries/[id]/route";
import { PATCH as statusPATCH } from "../../app/api/inquiries/[id]/status/route";

const DEMO = "renter-demo@example.com";
const draft = (): InquiryDraft => loadFixture("demo.draft");
const payload = (over: Partial<{ to: string; subject: string; body: string }> = {}) => ({
  to: DEMO,
  subject: draft().subject,
  body: draft().body,
  ...over,
});
const json = (url: string, method: string, body: unknown) =>
  new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as any;

async function clearStore() {
  const store = getStore();
  for (const key of await store.list("")) await store.delete(key);
}

beforeEach(async () => {
  vi.stubEnv("DATA_SOURCE", "fixture");
  vi.stubEnv("DEMO_RECIPIENT", DEMO);
  vi.stubEnv("ALLOW_REAL_RECIPIENTS", "false");
  mailer.kind = "gmail";
  mailer.send.mockReset();
  mailer.send.mockResolvedValue({ messageId: "msg-1", threadId: "gmail-thread-1" });
  await clearStore();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("approvalHash", () => {
  it("is stable, normalizes `to`, and changes with subject or body", () => {
    const p = payload();
    expect(approvalHash(p)).toMatch(/^[0-9a-f]{64}$/);
    expect(approvalHash(p)).toBe(approvalHash({ ...p }));
    expect(approvalHash({ ...p, to: `  ${DEMO.toUpperCase()} ` })).toBe(approvalHash(p));
    expect(approvalHash({ ...p, subject: p.subject + "!" })).not.toBe(approvalHash(p));
    expect(approvalHash({ ...p, body: p.body + "!" })).not.toBe(approvalHash(p));
  });
});

describe("saveDraft / draft route", () => {
  it("forces `to` to DEMO_RECIPIENT unless real recipients are allowed", async () => {
    await saveDraft(draft());
    expect((await getDraft(draft().id))?.to).toBe(DEMO);

    vi.stubEnv("DEMO_RECIPIENT", "");
    await saveDraft(draft());
    expect((await getDraft(draft().id))?.to).toBe("demo-recipient-not-set@example.invalid");

    vi.stubEnv("ALLOW_REAL_RECIPIENTS", "true");
    await saveDraft(draft());
    expect((await getDraft(draft().id))?.to).toBe(draft().to);
  });

  it("POST /api/inquiries/draft stores the draft and returns it with `to` = DEMO_RECIPIENT", async () => {
    const res = await draftPOST(
      json("http://test/api/inquiries/draft", "POST", { findingIds: ["f-2026-12-duplicate-charge"] }), // uncovered: the rent finding has an open demo thread
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as InquiryDraft;
    expect(body.to).toBe(DEMO);
    expect(await getDraft(body.id)).toEqual(body);
  });
});

describe("approveAndSend", () => {
  it("404 draft_not_found when there is no draft", async () => {
    await expect(approveAndSend("nope", payload())).rejects.toMatchObject({ status: 404, code: "draft_not_found" });
    const res = await approvePOST(json("http://test/api/inquiries/nope/approve", "POST", payload()), ctx("nope"));
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe("draft_not_found");
  });

  it("400 recipient_not_allowed for a non-demo recipient", async () => {
    await saveDraft(draft());
    await expect(
      approveAndSend(draft().id, payload({ to: "manager@demo-property.example" })),
    ).rejects.toMatchObject({ status: 400, code: "recipient_not_allowed" });
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it("gmail: sends exactly the approved email once; repeat approve is idempotent", async () => {
    await saveDraft(draft(), "issues");
    const p = payload();
    const res = await approvePOST(json(`http://test/api/inquiries/${draft().id}/approve`, "POST", p), ctx(draft().id));
    expect(res.status).toBe(200);
    const thread = (await res.json()) as InquiryThread;
    expect(thread.status).toBe("sent");
    expect(thread.gmailThreadId).toBe("gmail-thread-1");
    expect(thread.approvalHash).toBe(approvalHash(p));
    expect(thread.findingIds).toEqual(draft().findingIds);
    expect(thread.events.map((e) => e.type)).toEqual(["drafted", "approved", "sent"]);
    expect(mailer.send).toHaveBeenCalledTimes(1);
    expect(mailer.send).toHaveBeenCalledWith({ to: p.to, subject: p.subject, body: p.body });

    const again = await approveAndSend(draft().id, p, "issues");
    expect(again).toEqual(thread);
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });

  it("409 already_sent when the body changes after a send", async () => {
    await saveDraft(draft());
    await approveAndSend(draft().id, payload());
    await expect(approveAndSend(draft().id, payload({ body: "changed" }))).rejects.toMatchObject({
      status: 409,
      code: "already_sent",
    });
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });

  it("mailto: status stays approved and nothing is sent; re-approve with new content is allowed", async () => {
    mailer.kind = "mailto";
    await saveDraft(draft());
    const thread = await approveAndSend(draft().id, payload());
    expect(thread.status).toBe("approved");
    expect(thread.events.at(-1)?.type).toBe("note");
    const changed = payload({ subject: "Updated subject" });
    const re = await approveAndSend(draft().id, changed);
    expect(re.subject).toBe("Updated subject");
    expect(re.approvalHash).toBe(approvalHash(changed));
    expect(re.events.filter((e) => e.type === "approved")).toHaveLength(2);
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it("marks the thread failed when the mailer throws", async () => {
    mailer.send.mockRejectedValueOnce(new Error("smtp secret details"));
    await saveDraft(draft());
    const thread = await approveAndSend(draft().id, payload());
    expect(thread.status).toBe("failed");
    expect(JSON.stringify(thread)).not.toContain("smtp secret details");
    expect((await getThread(draft().id))?.status).toBe("failed");
  });

  it("send guard: never sends when the stored approval hash does not match", async () => {
    await saveDraft(draft());
    const store = getStore();
    const realSet = store.set.bind(store);
    vi.spyOn(store, "set").mockImplementation(async (key: string, value: unknown) => {
      if (key.startsWith("approval/")) return realSet(key, { ...(value as object), hash: "tampered" });
      return realSet(key, value);
    });
    await expect(approveAndSend(draft().id, payload())).rejects.toMatchObject({ status: 409 });
    expect(mailer.send).not.toHaveBeenCalled();
  });
});

describe("listThreads / GET routes", () => {
  it("issues mode includes fixture threads; a stored thread overrides a fixture with the same id", async () => {
    const fixtures = loadFixture("demo.inquiries");
    const override: InquiryThread = { ...fixtures[0], status: "closed" };
    await getStore().set(`thread/issues/${override.id}`, override);
    const list = await listThreads("issues");
    expect(list).toHaveLength(fixtures.length);
    expect(list.find((t) => t.id === override.id)?.status).toBe("closed");

    const res = await listGET(new Request("http://test/api/inquiries?fixture=issues"));
    expect(((await res.json()) as InquiryThread[]).length).toBe(fixtures.length);
  });

  it("clean mode returns only stored threads", async () => {
    expect(await listThreads("clean")).toEqual([]);
    await saveDraft(draft(), "clean");
    await approveAndSend(draft().id, payload(), "clean");
    const list = await listThreads("clean");
    expect(list.map((t) => t.id)).toEqual([draft().id]);
  });

  it("GET /api/inquiries/:id returns stored, then fixture (issues), else 404", async () => {
    const fixtureId = loadFixture("demo.inquiries")[0].id;
    expect((await threadGET(new Request("http://test/x?fixture=issues"), ctx(fixtureId))).status).toBe(200);
    expect((await threadGET(new Request("http://test/x?fixture=clean"), ctx(fixtureId))).status).toBe(404);
    const missing = await threadGET(new Request("http://test/x"), ctx("nope"));
    expect(missing.status).toBe(404);
    expect((await missing.json()).code).toBe("inquiry_not_found");
  });
});

describe("status PATCH", () => {
  it("persists the status, appends an event, and stores recovered only when given", async () => {
    await saveDraft(draft(), "issues");
    await approveAndSend(draft().id, payload(), "issues");
    const res = await statusPATCH(
      json(`http://test/api/inquiries/${draft().id}/status`, "PATCH", { status: "awaiting_response" }),
      ctx(draft().id),
    );
    expect(res.status).toBe(200);
    const t = (await res.json()) as InquiryThread;
    expect(t.status).toBe("awaiting_response");
    expect(t.recovered).toBeUndefined();
    expect(t.events.at(-1)).toMatchObject({ type: "status_change", summary: "Status changed to awaiting_response." });

    const resolved = await updateStatus(draft().id, {
      status: "resolved",
      note: "Credit issued.",
      recovered: { cents: 10000, currency: "USD" },
    }, "issues");
    expect(resolved.recovered).toEqual({ cents: 10000, currency: "USD" });
    expect(await getThread(draft().id, "issues")).toEqual(resolved);
    expect(resolved.events.at(-1)?.summary).toBe("Credit issued.");
  });

  it("copies a fixture thread into the store on first update", async () => {
    const fixtureId = loadFixture("demo.inquiries")[1].id;
    await updateStatus(fixtureId, { status: "under_review" });
    expect((await getThread(fixtureId))?.status).toBe("under_review");
  });

  it("rejects non-integer cents and unknown ids", async () => {
    const bad = await statusPATCH(
      json("http://test/x", "PATCH", { status: "resolved", recovered: { cents: 1.5, currency: "USD" } }),
      ctx(draft().id),
    );
    expect(bad.status).toBe(400);
    const missing = await statusPATCH(json("http://test/x", "PATCH", { status: "closed" }), ctx("nope"));
    expect(missing.status).toBe(404);
    expect((await missing.json()).code).toBe("inquiry_not_found");
  });
});

describe("durable sent marker (status edits cannot unlock a resend)", () => {
  for (const back of ["approved", "failed"] as const) {
    it(`sent -> stored status forced to ${back} -> re-approve with a different body is 409; one send`, async () => {
      await saveDraft(draft());
      const sent = await approveAndSend(draft().id, payload());
      // Simulate a status edit that bypassed the transition guard.
      await getStore().set(`thread/${draft().id}`, { ...sent, status: back });
      await expect(approveAndSend(draft().id, payload({ body: "changed" }))).rejects.toMatchObject({
        status: 409,
        code: "already_sent",
      });
      expect(mailer.send).toHaveBeenCalledTimes(1);
    });
  }

  it("PATCH back to drafted/approved/failed after a send is 400 invalid_transition", async () => {
    await saveDraft(draft(), "issues");
    await approveAndSend(draft().id, payload(), "issues");
    for (const status of ["drafted", "approved", "failed"]) {
      const res = await statusPATCH(json("http://test/x", "PATCH", { status }), ctx(draft().id));
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe("invalid_transition");
    }
    expect((await getThread(draft().id, "issues"))?.status).toBe("sent");
    const again = await approveAndSend(draft().id, payload({ body: "changed" }), "issues").catch((e) => e);
    expect(again).toMatchObject({ status: 409, code: "already_sent" });
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });

  it("mailto: approved -> PATCH sent -> approve with a different body is 409; nothing sent", async () => {
    mailer.kind = "mailto";
    await saveDraft(draft(), "issues");
    await approveAndSend(draft().id, payload(), "issues");
    const res = await statusPATCH(json("http://test/x", "PATCH", { status: "sent" }), ctx(draft().id));
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("sent");
    await expect(approveAndSend(draft().id, payload({ body: "changed" }), "issues")).rejects.toMatchObject({
      status: 409,
      code: "already_sent",
    });
    const back = await statusPATCH(json("http://test/x", "PATCH", { status: "approved" }), ctx(draft().id));
    expect(back.status).toBe(400);
    expect(mailer.send).not.toHaveBeenCalled();
  });
});

describe("single-flight approve", () => {
  it("two concurrent identical approves send exactly once and return the same thread", async () => {
    await saveDraft(draft());
    let release!: () => void;
    mailer.send.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ messageId: "msg-1", threadId: "gmail-thread-1" });
        }),
    );
    const both = Promise.all([approveAndSend(draft().id, payload()), approveAndSend(draft().id, payload())]);
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    release();
    const [a, b] = await both;
    expect(mailer.send).toHaveBeenCalledTimes(1);
    expect(a.id).toBe(b.id);
    expect(a.status).toBe("sent");
    expect(b.status).toBe("sent");
  });

  it("a fresh sending marker from another instance counts as sent; a stale one does not", async () => {
    await saveDraft(draft());
    mailer.kind = "mailto";
    await approveAndSend(draft().id, payload());
    mailer.kind = "gmail";
    const store = getStore();
    const key = `approval/${draft().id}`;
    const approval = (await store.get<Record<string, unknown>>(key))!;
    await store.set(key, { ...approval, sendingAt: new Date().toISOString() });
    await expect(approveAndSend(draft().id, payload({ body: "changed" }))).rejects.toMatchObject({
      status: 409,
      code: "already_sent",
    });
    await store.set(key, { ...approval, sendingAt: new Date(Date.now() - 3 * 60 * 1000).toISOString() });
    const t = await approveAndSend(draft().id, payload({ body: "changed" }));
    expect(t.status).toBe("sent");
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });
});

describe("retry after a failed send", () => {
  it("re-approving a failed inquiry with the same content retries the send once", async () => {
    await saveDraft(draft());
    mailer.send.mockRejectedValueOnce(new Error("temporary"));
    const failed = await approveAndSend(draft().id, payload());
    expect(failed.status).toBe("failed");
    const retried = await approveAndSend(draft().id, payload());
    expect(retried.status).toBe("sent");
    expect(retried.gmailThreadId).toBe("gmail-thread-1");
    expect(mailer.send).toHaveBeenCalledTimes(2); // one failure, one success
    const again = await approveAndSend(draft().id, payload());
    expect(again).toEqual(retried);
    expect(mailer.send).toHaveBeenCalledTimes(2);
    expect(await mailer.send.mock.results[1].value).toEqual({ messageId: "msg-1", threadId: "gmail-thread-1" });
  });
});

describe("delivered but the sent marker write fails", () => {
  it("never marks a delivered inquiry failed and never sends it again", async () => {
    await saveDraft(draft());
    const store = getStore();
    const realSet = store.set.bind(store);
    vi.spyOn(store, "set").mockImplementation(async (key: string, value: unknown) => {
      if (key.startsWith("approval/") && (value as { sentAt?: string }).sentAt) throw new Error("blob down");
      return realSet(key, value);
    });
    await expect(approveAndSend(draft().id, payload())).rejects.toMatchObject({
      status: 500,
      code: "send_state_unrecorded",
    });
    expect((await getThread(draft().id))?.status).not.toBe("failed");
    await approveAndSend(draft().id, payload()).catch(() => undefined);
    await expect(approveAndSend(draft().id, payload({ body: "changed" }))).rejects.toMatchObject({ status: 409 });
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });

  it("a single failed marker write is retried and the send is recorded", async () => {
    await saveDraft(draft());
    const store = getStore();
    const realSet = store.set.bind(store);
    let thrown = false;
    vi.spyOn(store, "set").mockImplementation(async (key: string, value: unknown) => {
      if (!thrown && key.startsWith("approval/") && (value as { sentAt?: string }).sentAt) {
        thrown = true;
        throw new Error("blob blip");
      }
      return realSet(key, value);
    });
    expect((await approveAndSend(draft().id, payload())).status).toBe("sent");
    expect((await approveAndSend(draft().id, payload())).status).toBe("sent");
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });
});
