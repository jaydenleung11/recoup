// N6: scheduled jobs prepare drafts and records, and never send.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InboundMessage, InquiryThread } from "../../lib/contracts";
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

async function seed(over: Partial<InquiryThread> = {}) {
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
  await getStore().set(`thread/${thread.id}`, thread);
}

beforeEach(() => {
  vi.stubEnv("RECOUP_STORE", "memory");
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
});

describe("runMonthlyCheckin", () => {
  it("records the period once and sends nothing", async () => {
    expect(await runMonthlyCheckin(later)).toEqual({ period: "2026-12" });
    await runMonthlyCheckin(new Date("2026-12-20T00:00:00.000Z"));
    expect(await getStore().get("checkin/2026-12")).toEqual({ period: "2026-12", createdAt: later.toISOString() });
    expect(mailer.send).not.toHaveBeenCalled();
  });
});
