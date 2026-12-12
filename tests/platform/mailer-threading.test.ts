// T8: a send into an existing Gmail thread replies to the original message. Gmail is fully mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InquiryThread } from "../../lib/contracts";
import { getStore, resetStoreForTests } from "../../lib/store";

const mocks = vi.hoisted(() => ({ send: vi.fn(), threadsGet: vi.fn() }));

vi.mock("@googleapis/gmail", () => {
  class OAuth2 {
    setCredentials = vi.fn();
  }
  return {
    auth: { OAuth2 },
    gmail: () => ({ users: { messages: { send: mocks.send }, threads: { get: mocks.threadsGet } } }),
  };
});

import { runFollowups } from "../../lib/platform/checkin";
import { getDraft } from "../../lib/platform/inquiries";
import { GmailMailer, MailtoMailer } from "../../lib/platform/mailer";

const DEMO = "demo@recoup.example";
const ORIGINAL_ID = "<original-123@mail.gmail.com>";
const email = { to: DEMO, subject: "Re: Billing question", body: "Following up." };

const thread = (...ids: string[]) => ({
  data: { messages: ids.map((value) => ({ payload: { headers: [{ name: "Message-Id", value }] } })) },
});

function sentHeaders() {
  const { raw, threadId } = mocks.send.mock.calls[0][0].requestBody;
  const head = Buffer.from(raw, "base64url").toString("utf8").split("\r\n\r\n")[0];
  const get = (n: string) => head.split("\r\n").find((h) => h.startsWith(`${n}: `))?.slice(n.length + 2);
  return { get, head, threadId };
}

beforeEach(() => {
  vi.stubEnv("GMAIL_CLIENT_ID", "id");
  vi.stubEnv("GMAIL_CLIENT_SECRET", "secret");
  vi.stubEnv("GMAIL_REFRESH_TOKEN", "token");
  vi.stubEnv("DEMO_RECIPIENT", DEMO);
  vi.stubEnv("ALLOW_REAL_RECIPIENTS", "false");
  vi.stubEnv("RECOUP_STORE", "memory");
  vi.stubEnv("FOLLOWUP_MINUTES", "2");
  resetStoreForTests();
  mocks.send.mockReset();
  mocks.send.mockResolvedValue({ data: { id: "m2", threadId: "t-1" } });
  mocks.threadsGet.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("GmailMailer threading", () => {
  it("sets In-Reply-To and References to the original Message-ID and keeps the thread id", async () => {
    mocks.threadsGet.mockResolvedValue(thread(ORIGINAL_ID, "<later@mail.gmail.com>"));
    await new GmailMailer().send({ ...email, threadId: "t-1" });
    const h = sentHeaders();
    expect(h.threadId).toBe("t-1");
    expect(h.get("In-Reply-To")).toBe(ORIGINAL_ID);
    expect(h.get("References")).toBe(ORIGINAL_ID);
    expect(h.get("Subject")).toBe(email.subject); // exactly what the renter approved
    expect(mocks.threadsGet).toHaveBeenCalledWith({
      userId: "me",
      id: "t-1",
      format: "metadata",
      metadataHeaders: ["Message-ID"],
    });
  });

  it("leaves the first send unchanged", async () => {
    await new GmailMailer().send(email);
    const h = sentHeaders();
    expect(h.head).not.toMatch(/In-Reply-To|References/);
    expect(h.threadId).toBeUndefined();
    expect(mocks.threadsGet).not.toHaveBeenCalled();
  });

  it.each(["<a@b.c>\r\nBcc: x@evil.example", "no-angle-brackets", ""])("never copies a malformed Message-ID (%j)", async (id) => {
    mocks.threadsGet.mockResolvedValue(thread(id));
    await new GmailMailer().send({ ...email, threadId: "t-1" });
    expect(sentHeaders().head).not.toMatch(/Bcc|In-Reply-To|References/);
  });

  it("still sends into the thread when the original cannot be read", async () => {
    mocks.threadsGet.mockRejectedValue(new Error("boom"));
    await new GmailMailer().send({ ...email, threadId: "t-1" });
    expect(sentHeaders().threadId).toBe("t-1");
  });

  it("MailtoMailer is unchanged: no gmail calls", async () => {
    await new MailtoMailer().send({ ...email, threadId: "t-1" });
    expect(mocks.threadsGet).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });
});

describe("follow-up draft subject", () => {
  it.each([
    ["Billing question", "Re: Billing question"],
    ["Re: Billing question", "Re: Billing question"],
    ["RE: re: Billing question", "Re: Billing question"],
  ])("prefixes Re: exactly once (%s)", async (subject, expected) => {
    mocks.threadsGet.mockResolvedValue(thread(ORIGINAL_ID));
    const sentAt = "2026-12-01T00:00:00.000Z";
    await getStore().set<InquiryThread>("thread/inq-1", {
      id: "inq-1",
      findingIds: [],
      status: "sent",
      to: DEMO,
      subject,
      gmailThreadId: "t-1",
      events: [{ at: sentAt, type: "sent", summary: "Sent." }],
    });
    await runFollowups(new Date("2026-12-01T00:05:00.000Z"));
    expect((await getDraft("inq-1-f1"))?.subject).toBe(expected);
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
