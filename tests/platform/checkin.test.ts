// N6: scheduled jobs prepare drafts and records, and never send.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as approvePost } from "../../app/api/inquiries/[id]/approve/route";
import type { InboundMessage, InquiryDraft, InquiryThread, OutboundEmail } from "../../lib/contracts";
import { getStore, resetStoreForTests } from "../../lib/store";

const mailer = vi.hoisted(() => ({
  send: vi.fn(),
  readThread: vi.fn<(id: string) => Promise<InboundMessage[]>>(),
}));

vi.mock("../../lib/platform/mailer", () => ({
  getMailer: () => mailer,
  mailerKind: () => "gmail",
  allowedRecipient: () => true,
}));

import { runFollowups, runMonthlyCheckin } from "../../lib/platform/checkin";
import { getDraft, getThread } from "../../lib/platform/inquiries";

const DEMO = "renter-demo@example.com";
const SENT_AT = "2026-12-01T00:00:00.000Z";
const later = new Date("2026-12-01T00:05:00.000Z");
const message = (id: string): InboundMessage => ({ id, threadId: "g1", from: "x", at: SENT_AT, snippet: "" });

async function seed(over: Partial<InquiryThread> = {}, scope = "") {
  const thread: InquiryThread = {
    id: "inq-1",
    findingIds: ["f1"],
    status: "sent",
    to: "manager@example.com",
    subject: "Question about my invoice",
    gmailThreadId: "g1",
    events: [{ at: SENT_AT, type: "sent", summary: "Sent." }],
    ...over,
  };
  await getStore().set(key("thread", thread.id, scope), thread);
}

const key = (kind: string, id: string, scope: string) => (scope ? `${kind}/${scope}/${id}` : `${kind}/${id}`);
const approve = (sentAt: string, scope = "", id = "inq-1") =>
  getStore().set(key("approval", id, scope), { hash: "h", at: SENT_AT, to: DEMO, subject: "s", sentAt });
const sentEvent = (at: string): InquiryThread["events"] => [{ at, type: "sent", summary: "Sent." }];
const types = async (k: string) => (await getStore().get<InquiryThread>(k))?.events.map((e) => e.type);

beforeEach(() => {
  vi.stubEnv("RECOUP_STORE", "memory");
  vi.stubEnv("DATA_SOURCE", "fixture");
  vi.stubEnv("DEMO_RECIPIENT", DEMO);
  vi.stubEnv("ALLOW_REAL_RECIPIENTS", "false");
  vi.stubEnv("FOLLOWUP_MINUTES", "2");
  resetStoreForTests();
  mailer.send.mockReset();
  mailer.readThread.mockReset();
  mailer.readThread.mockResolvedValue([message("m1")]);
});

afterEach(() => vi.unstubAllEnvs());

describe("runFollowups", () => {
  it("prepares one draft to the demo recipient, once, and sends nothing", async () => {
    await seed();
    expect(await runFollowups(later)).toEqual({ drafted: ["inq-1-f1"] });
    expect(await runFollowups(later)).toEqual({ drafted: [] });
    expect((await getDraft("inq-1-f1"))?.to).toBe(DEMO);
    expect((await getThread("inq-1"))?.events.filter((e) => e.type === "followup")).toHaveLength(1);
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it("waits until FOLLOWUP_MINUTES have passed", async () => {
    await seed();
    expect(await runFollowups(new Date("2026-12-01T00:01:00.000Z"))).toEqual({ drafted: [] });
  });

  it("skips unsent, answered and follow-up threads", async () => {
    await seed({ id: "a", status: "approved" });
    await seed({ id: "b", events: [{ at: SENT_AT, type: "reply", summary: "Reply." }] });
    await seed({ id: "c-f1" });
    expect(await runFollowups(later)).toEqual({ drafted: [] });
  });

  it("skips a Gmail thread that has a reply, or that cannot be read", async () => {
    await seed();
    mailer.readThread.mockResolvedValue([message("m1"), message("m2")]);
    expect(await runFollowups(later)).toEqual({ drafted: [] });
    mailer.readThread.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await runFollowups(later)).toEqual({ drafted: [] });
  });

  it.each(["issues", "clean"])("keeps the draft and the followup event in the parent's %s scope", async (scope) => {
    await seed({}, scope);
    expect(await runFollowups(later)).toEqual({ drafted: ["inq-1-f1"] });
    expect(await runFollowups(later)).toEqual({ drafted: [] });
    expect(await getStore().list("draft/")).toEqual([`draft/${scope}/inq-1-f1`]);
    expect(await getStore().list("thread/")).toEqual([`thread/${scope}/inq-1`]);
    expect(await types(`thread/${scope}/inq-1`)).toEqual(["sent", "followup"]);
  });

  it("follows up the same id separately in each scope", async () => {
    await seed({ findingIds: ["from-issues"] }, "issues");
    await seed({ findingIds: ["from-clean"] }, "clean");
    expect(await runFollowups(later)).toEqual({ drafted: ["inq-1-f1", "inq-1-f1"] });
    for (const scope of ["issues", "clean"]) {
      const draft = await getStore().get<InquiryDraft>(`draft/${scope}/inq-1-f1`);
      expect(draft?.findingIds).toEqual([`from-${scope}`]);
      expect(await types(`thread/${scope}/inq-1`)).toEqual(["sent", "followup"]);
    }
    expect(await getStore().list("thread/")).toEqual(["thread/clean/inq-1", "thread/issues/inq-1"]);
  });

  it("uses the plain keys when DATA_SOURCE=live", async () => {
    vi.stubEnv("DATA_SOURCE", "live");
    await seed();
    expect(await runFollowups(later)).toEqual({ drafted: ["inq-1-f1"] });
    expect(await getStore().list("draft/")).toEqual(["draft/inq-1-f1"]);
    expect(await getStore().list("thread/")).toEqual(["thread/inq-1"]);
    expect(await types("thread/inq-1")).toEqual(["sent", "followup"]);
  });

  const layouts = [
    { source: "fixture", scope: "" },
    { source: "fixture", scope: "issues" },
    { source: "fixture", scope: "clean" },
    { source: "live", scope: "" },
  ];
  const recent = "2026-12-01T00:04:00.000Z";

  it.each(layouts)("prefers a recent approval.sentAt over an old sent event ($source '$scope')", async ({ source, scope }) => {
    vi.stubEnv("DATA_SOURCE", source);
    await seed({}, scope);
    await approve(recent, scope);
    expect(await runFollowups(later)).toEqual({ drafted: [] });
  });

  it.each(layouts)("prefers an old approval.sentAt over a recent sent event ($source '$scope')", async ({ source, scope }) => {
    vi.stubEnv("DATA_SOURCE", source);
    await seed({ events: sentEvent(recent) }, scope);
    await approve(SENT_AT, scope);
    expect(await runFollowups(later)).toEqual({ drafted: ["inq-1-f1"] });
  });

  it.each([
    { where: "approval.sentAt", events: sentEvent(recent), sentAt: "not-a-date" },
    { where: "the sent event", events: sentEvent("not-a-date"), sentAt: undefined },
  ])("never treats an unparseable time in $where as due, and carries on", async ({ events, sentAt }) => {
    await seed({ id: "a-bad", events });
    if (sentAt) await approve(sentAt, "", "a-bad");
    await seed({ id: "b-good" });
    expect(await runFollowups(later)).toEqual({ drafted: ["b-good-f1"] });
    expect(await getDraft("a-bad-f1")).toBeUndefined();
    expect(await types("thread/a-bad")).toEqual(["sent"]);
  });

  it.each([undefined, "soon", "0", "-5"])("waits the default 3 days when FOLLOWUP_MINUTES is %s", async (value) => {
    vi.stubEnv("FOLLOWUP_MINUTES", value);
    await seed();
    const due = Date.parse(SENT_AT) + 3 * 24 * 60 * 60_000;
    expect(await runFollowups(new Date(due - 60_000))).toEqual({ drafted: [] });
    expect(await runFollowups(new Date(due + 60_000))).toEqual({ drafted: ["inq-1-f1"] });
  });

  it("follows up a thread that is awaiting_response", async () => {
    await seed({ status: "awaiting_response" });
    expect(await runFollowups(later)).toEqual({ drafted: ["inq-1-f1"] });
  });

  it("keeps the thread's recipient when real recipients are allowed", async () => {
    vi.stubEnv("ALLOW_REAL_RECIPIENTS", "true");
    await seed();
    await runFollowups(later);
    expect((await getDraft("inq-1-f1"))?.to).toBe("manager@example.com");
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it("skips a thread whose <id>-f1 is too long for a draft id (98 chars), but not one at 97", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const tooLong = "a".repeat(98);
    const longest = "b".repeat(97);
    await seed({ id: tooLong });
    await seed({ id: longest });
    expect(await runFollowups(later)).toEqual({ drafted: [`${longest}-f1`] });
    expect(await getStore().list("draft/")).toEqual([`draft/${longest}-f1`]);
    expect(await types(`thread/${tooLong}`)).toEqual(["sent"]);
    expect(await types(`thread/${longest}`)).toEqual(["sent", "followup"]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("skips a thread whose id has characters a draft id cannot hold, and carries on", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await seed({ id: "a_bad.id" });
    await seed({ id: "b-good" });
    expect(await runFollowups(later)).toEqual({ drafted: ["b-good-f1"] });
    expect(await getStore().list("draft/")).toEqual(["draft/b-good-f1"]);
    expect(await types("thread/a_bad.id")).toEqual(["sent"]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("approving a follow-up draft through the route", () => {
  const post = (id: string, fixture: string, draft: InquiryDraft) =>
    approvePost(
      new Request(`http://localhost/api/inquiries/${id}/approve?fixture=${fixture}`, {
        method: "POST",
        body: JSON.stringify({ to: draft.to, subject: draft.subject, body: draft.body }),
      }),
      { params: Promise.resolve({ id }) },
    );

  it.each([
    { parent: "issues", other: "clean" },
    { parent: "clean", other: "issues" },
  ])("sends it in the parent's Gmail thread under ?fixture=$parent only", async ({ parent, other }) => {
    // Like Gmail: a send keeps the thread it was given, else it starts a new one.
    mailer.send.mockImplementation(async (email: OutboundEmail & { threadId?: string }) => ({
      messageId: "m2",
      threadId: email.threadId ?? "g-new",
    }));
    await seed({ gmailThreadId: "g-parent" }, parent);
    expect(await runFollowups(later)).toEqual({ drafted: ["inq-1-f1"] });
    const draft = (await getDraft("inq-1-f1", parent))!;

    const hidden = await post("inq-1-f1", other, draft);
    expect(hidden.status).toBe(404);
    expect(await hidden.json()).toMatchObject({ code: "draft_not_found" });
    expect(mailer.send).not.toHaveBeenCalled();
    expect(await getStore().list("approval/")).toEqual([]);
    expect(await getStore().list("thread/")).toEqual([`thread/${parent}/inq-1`]);

    const res = await post("inq-1-f1", parent, draft);
    expect(res.status).toBe(200);
    expect(mailer.send).toHaveBeenCalledTimes(1);
    expect(mailer.send).toHaveBeenCalledWith({ to: DEMO, subject: draft.subject, body: draft.body, threadId: "g-parent" });
    expect(await res.json()).toMatchObject({ id: "inq-1-f1", status: "sent", gmailThreadId: "g-parent" });
    expect((await getStore().get<InquiryThread>(`thread/${parent}/inq-1-f1`))?.gmailThreadId).toBe("g-parent");
  });
});

describe("runMonthlyCheckin", () => {
  it("records the period once and sends nothing", async () => {
    expect(await runMonthlyCheckin(later)).toEqual({ period: "2026-12" });
    await runMonthlyCheckin(new Date("2026-12-20T00:00:00.000Z"));
    expect(await getStore().get("checkin/2026-12")).toEqual({ period: "2026-12", createdAt: later.toISOString() });
    expect(mailer.send).not.toHaveBeenCalled();
  });
});
