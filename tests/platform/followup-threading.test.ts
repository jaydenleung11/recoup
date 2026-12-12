// T17: a follow-up approval (`<parentId>-f1`) is sent into the parent's Gmail thread; a first send is not.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InquiryDraft, InquiryThread } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";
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

import { approvalHash, approveAndSend, saveDraft } from "../../lib/platform/inquiries";

const DEMO = "renter-demo@example.com";
const P = { to: DEMO, subject: "Following up: December charges", body: "Please clarify the potential discrepancy." };

const draft = (id: string, findingIds?: string[]): InquiryDraft => ({
  ...loadFixture("demo.draft"),
  id,
  to: DEMO,
  subject: P.subject,
  body: P.body,
  ...(findingIds ? { findingIds } : {}),
});
// A first send for a finding the parent thread does not cover (one open inquiry per finding).
const OTHER_FINDING = ["f-2026-12-duplicate-charge"];
const parent = (id: string, gmailThreadId?: string): InquiryThread => ({
  id,
  findingIds: ["f-2026-12-rent-mismatch"],
  status: "awaiting_response",
  to: DEMO,
  subject: "Clarification regarding December rent charges",
  events: [{ at: "2026-12-07T15:06:00Z", type: "sent", summary: "Sent to the property manager." }],
  ...(gmailThreadId ? { gmailThreadId } : {}),
});
// scope "" = live/upload plain keys; "issues" | "clean" = fixture scopes.
const putParent = (t: InquiryThread, scope: string) => getStore().set(scope ? `thread/${scope}/${t.id}` : `thread/${t.id}`, t);
const lastSend = () => mailer.send.mock.calls[mailer.send.mock.calls.length - 1][0];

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
  vi.stubEnv("DEMO_RECIPIENT", DEMO);
  vi.stubEnv("ALLOW_REAL_RECIPIENTS", "false");
  mailer.send.mockClear();
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
  setDataSource(saved);
});

describe("live mode (scope '')", () => {
  beforeEach(() => setDataSource("live"));

  it("sends a follow-up into the parent's gmail thread", async () => {
    await putParent(parent("inq-parent-1", "gmail-parent-1"), "");
    await saveDraft(draft("inq-parent-1-f1"), "");
    const t = await approveAndSend("inq-parent-1-f1", P, "");
    expect(mailer.send).toHaveBeenCalledTimes(1);
    expect(lastSend()).toEqual({ ...P, threadId: "gmail-parent-1" });
    expect(t.status).toBe("sent");
  });

  it("a first send passes no threadId", async () => {
    await saveDraft(draft("inq-first-1"), "");
    await approveAndSend("inq-first-1", P, "");
    expect(mailer.send).toHaveBeenCalledTimes(1);
    expect(lastSend().threadId).toBeUndefined();
    expect(lastSend()).toEqual(P);
  });

  it("a follow-up whose parent has no gmailThreadId sends without threadId and does not throw", async () => {
    await putParent(parent("inq-parent-2"), ""); // e.g. a mailto-sent parent
    await saveDraft(draft("inq-parent-2-f1"), "");
    const t = await approveAndSend("inq-parent-2-f1", P, "");
    expect(lastSend().threadId).toBeUndefined();
    expect(t.status).toBe("sent");
  });

  it("a follow-up whose parent thread does not exist sends without threadId and does not throw", async () => {
    await saveDraft(draft("inq-orphan-f1"), "");
    const t = await approveAndSend("inq-orphan-f1", P, "");
    expect(lastSend().threadId).toBeUndefined();
    expect(t.status).toBe("sent");
  });

  it("only a trailing -f1 marks a follow-up: an id that merely contains it is a first send", async () => {
    await putParent(parent("inq-x", "gmail-x"), "");
    await saveDraft(draft("inq-x-f1-extra", OTHER_FINDING), "");
    await approveAndSend("inq-x-f1-extra", P, "");
    expect(lastSend().threadId).toBeUndefined();
  });

  it("the approval hash is over to/subject/body only (threadId is not part of it)", async () => {
    await putParent(parent("inq-parent-3", "gmail-parent-3"), "");
    await saveDraft(draft("inq-parent-3-f1"), "");
    await saveDraft(draft("inq-plain-3", OTHER_FINDING), "");
    const followUp = await approveAndSend("inq-parent-3-f1", P, "");
    const first = await approveAndSend("inq-plain-3", P, "");
    expect(followUp.approvalHash).toBe(approvalHash(P));
    expect(first.approvalHash).toBe(followUp.approvalHash);
    const stored = await getStore().get<{ hash: string }>("approval/inq-parent-3-f1");
    expect(stored?.hash).toBe(approvalHash(P));
    expect(lastSend()).toMatchObject({ to: P.to, subject: P.subject, body: P.body });
  });

  it("the thread id is recorded from the send result, not copied from the parent", async () => {
    await putParent(parent("inq-parent-4", "gmail-parent-4"), "");
    await saveDraft(draft("inq-parent-4-f1"), "");
    const t = await approveAndSend("inq-parent-4-f1", P, "");
    expect(t.gmailThreadId).toBe("gmail-new-1");
  });

  it("sends exactly once even if approved twice with the same payload", async () => {
    await putParent(parent("inq-parent-5", "gmail-parent-5"), "");
    await saveDraft(draft("inq-parent-5-f1"), "");
    await approveAndSend("inq-parent-5-f1", P, "");
    await approveAndSend("inq-parent-5-f1", P, "");
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });
});

describe("fixture mode: the parent is read from the same fixture scope", () => {
  beforeEach(() => setDataSource(undefined));

  it("uses the parent stored under the scope being approved", async () => {
    await putParent(parent("inq-parent-6", "gmail-issues-6"), "issues");
    await putParent(parent("inq-parent-6", "gmail-clean-6"), "clean");
    await saveDraft(draft("inq-parent-6-f1"), "issues");
    await saveDraft(draft("inq-parent-6-f1"), "clean");

    await approveAndSend("inq-parent-6-f1", P, "clean");
    expect(lastSend().threadId).toBe("gmail-clean-6");
    await approveAndSend("inq-parent-6-f1", P, "issues");
    expect(lastSend().threadId).toBe("gmail-issues-6");
  });

  it("never borrows a parent thread from the other fixture", async () => {
    await putParent(parent("inq-parent-7", "gmail-issues-7"), "issues");
    await saveDraft(draft("inq-parent-7-f1"), "clean");
    const t = await approveAndSend("inq-parent-7-f1", P, "clean");
    expect(lastSend().threadId).toBeUndefined();
    expect(t.status).toBe("sent");
  });

  it("a follow-up to a demo fixture thread (no gmailThreadId) sends without threadId", async () => {
    await saveDraft(draft("inq-2026-12-rent-f1"), "issues");
    const t = await approveAndSend("inq-2026-12-rent-f1", P, "issues");
    expect(lastSend().threadId).toBeUndefined();
    expect(t.status).toBe("sent");
  });

  it("a first send in fixture mode passes no threadId", async () => {
    await saveDraft(draft("inq-first-8"), "issues");
    await approveAndSend("inq-first-8", P, "issues");
    expect(lastSend().threadId).toBeUndefined();
  });
});
