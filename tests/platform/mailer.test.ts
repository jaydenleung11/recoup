import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// No network, no real email: the whole Gmail SDK is mocked.
const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  threadsGet: vi.fn(),
  setCredentials: vi.fn(),
  gmail: vi.fn(),
}));

vi.mock("@googleapis/gmail", () => {
  class OAuth2 {
    constructor(..._args: unknown[]) {}
    setCredentials = mocks.setCredentials;
    generateAuthUrl = vi.fn();
    getToken = vi.fn();
  }
  mocks.gmail.mockImplementation(() => ({
    users: { messages: { send: mocks.send }, threads: { get: mocks.threadsGet } },
  }));
  return { auth: { OAuth2 }, gmail: mocks.gmail };
});

import {
  GmailMailer,
  MailtoMailer,
  allowedRecipient,
  getMailer,
  mailerKind,
  mailtoLink,
} from "../../lib/platform/mailer";
import { upsertEnvLine } from "../../scripts/gmail-auth";

const DEMO = "demo@recoup.example";

function setGmailEnv() {
  vi.stubEnv("GMAIL_CLIENT_ID", "test-client-id");
  vi.stubEnv("GMAIL_CLIENT_SECRET", "test-client-secret");
  vi.stubEnv("GMAIL_REFRESH_TOKEN", "test-refresh-token");
}

function decodeRaw(raw: string) {
  const text = Buffer.from(raw, "base64url").toString("utf8");
  const [head, ...rest] = text.split("\r\n\r\n");
  const headers = head.split("\r\n");
  const get = (n: string) => headers.find((h) => h.startsWith(`${n}: `))?.slice(n.length + 2);
  const body = Buffer.from(rest.join("\r\n\r\n").replace(/\r\n/g, ""), "base64").toString("utf8");
  return { head, get, body };
}

beforeEach(() => {
  vi.unstubAllEnvs();
  for (const k of ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN", "ALLOW_REAL_RECIPIENTS"])
    vi.stubEnv(k, "");
  vi.stubEnv("DEMO_RECIPIENT", DEMO);
  mocks.send.mockReset();
  mocks.threadsGet.mockReset();
  mocks.setCredentials.mockReset();
  mocks.gmail.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("getMailer / mailerKind", () => {
  it("uses mailto unless all three GMAIL_* vars are set", () => {
    expect(mailerKind()).toBe("mailto");
    expect(getMailer()).toBeInstanceOf(MailtoMailer);
    vi.stubEnv("GMAIL_CLIENT_ID", "a");
    vi.stubEnv("GMAIL_CLIENT_SECRET", "b");
    expect(mailerKind()).toBe("mailto");
    expect(getMailer()).toBeInstanceOf(MailtoMailer);
    vi.stubEnv("GMAIL_REFRESH_TOKEN", "c");
    expect(mailerKind()).toBe("gmail");
    expect(getMailer()).toBeInstanceOf(GmailMailer);
    vi.stubEnv("GMAIL_CLIENT_ID", "");
    expect(mailerKind()).toBe("mailto");
  });

  it("constructs the gmail client lazily", () => {
    setGmailEnv();
    getMailer();
    expect(mocks.gmail).not.toHaveBeenCalled();
  });
});

describe("allowedRecipient", () => {
  it("allows only DEMO_RECIPIENT by default (trimmed, case-insensitive)", () => {
    expect(allowedRecipient(DEMO)).toBe(true);
    expect(allowedRecipient("  Demo@Recoup.EXAMPLE ")).toBe(true);
    vi.stubEnv("DEMO_RECIPIENT", "  DEMO@recoup.example  ");
    expect(allowedRecipient(DEMO)).toBe(true);
    expect(allowedRecipient("manager@property.example")).toBe(false);
  });

  it("refuses everything when DEMO_RECIPIENT is unset or blank", () => {
    vi.stubEnv("DEMO_RECIPIENT", "");
    expect(allowedRecipient(DEMO)).toBe(false);
    expect(allowedRecipient("")).toBe(false);
    vi.stubEnv("DEMO_RECIPIENT", "   ");
    expect(allowedRecipient(DEMO)).toBe(false);
    expect(allowedRecipient("")).toBe(false);
  });

  it("allows plausible addresses when ALLOW_REAL_RECIPIENTS=true", () => {
    vi.stubEnv("ALLOW_REAL_RECIPIENTS", "true");
    expect(allowedRecipient("manager@property.example")).toBe(true);
    expect(allowedRecipient("not-an-address")).toBe(false);
    expect(allowedRecipient("a@b@c")).toBe(false);
    expect(allowedRecipient("a b@c.example")).toBe(false);
    vi.stubEnv("ALLOW_REAL_RECIPIENTS", "TRUE");
    expect(allowedRecipient("manager@property.example")).toBe(false);
  });

  it("rejects CR, LF and commas even when real recipients are allowed", () => {
    const bad = [`${DEMO}\r\nBcc: x@evil.example`, `${DEMO}\n`, `${DEMO}\r`, `${DEMO},x@evil.example`];
    for (const b of bad) expect(allowedRecipient(b)).toBe(false);
    vi.stubEnv("ALLOW_REAL_RECIPIENTS", "true");
    for (const b of bad) expect(allowedRecipient(b)).toBe(false);
  });
});

describe("MailtoMailer", () => {
  it("never sends and never touches gmail", async () => {
    const m = new MailtoMailer();
    const r = await m.send({ to: "anyone@example.com", subject: "s", body: "b" });
    expect(r.messageId).toMatch(/^mailto-.+/);
    expect(r.threadId).toMatch(/^mailto-.+/);
    expect(await m.readThread(r.threadId)).toEqual([]);
    expect(mocks.gmail).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.threadsGet).not.toHaveBeenCalled();
  });
});

describe("mailtoLink", () => {
  it("encodes subject and body", () => {
    const link = mailtoLink({ to: DEMO, subject: "Rent & fees? 100%", body: "Line 1\nLine 2 = $12.00 #ref" });
    expect(link).toBe(
      `mailto:${encodeURIComponent(DEMO)}?subject=Rent%20%26%20fees%3F%20100%25&body=Line%201%0ALine%202%20%3D%20%2412.00%20%23ref`,
    );
    expect(decodeURIComponent(link.split("body=")[1])).toBe("Line 1\nLine 2 = $12.00 #ref");
  });
});

describe("GmailMailer", () => {
  it("builds an RFC 2822 message and calls users.messages.send once as 'me'", async () => {
    setGmailEnv();
    mocks.send.mockResolvedValue({ data: { id: "msg-1", threadId: "thr-1" } });
    const body = "Hello,\n\nPlease clarify the $45.00 charge on 2026-12-01.\n\nThanks — Renter";
    const r = await new GmailMailer().send({ to: DEMO, subject: "Billing question", body });
    expect(r).toEqual({ messageId: "msg-1", threadId: "thr-1" });
    expect(mocks.setCredentials).toHaveBeenCalledWith({ refresh_token: "test-refresh-token" });
    expect(mocks.send).toHaveBeenCalledTimes(1);
    const arg = mocks.send.mock.calls[0][0];
    expect(arg.userId).toBe("me");
    expect(arg.requestBody.threadId).toBeUndefined();
    const msg = decodeRaw(arg.requestBody.raw);
    expect(msg.get("To")).toBe(DEMO);
    expect(msg.get("Subject")).toBe("Billing question");
    expect(msg.get("MIME-Version")).toBe("1.0");
    expect(msg.get("Content-Type")).toBe("text/plain; charset=UTF-8");
    expect(msg.body).toBe(body);
  });

  it("RFC 2047-encodes non-ASCII subjects and passes threadId", async () => {
    setGmailEnv();
    mocks.send.mockResolvedValue({ data: { id: "m", threadId: "t-9" } });
    const subject = "Café fee question — December";
    await new GmailMailer().send({ to: DEMO, subject, body: "b", threadId: "t-9" });
    const arg = mocks.send.mock.calls[0][0];
    expect(arg.requestBody.threadId).toBe("t-9");
    const { head } = decodeRaw(arg.requestBody.raw);
    const subjLine = head.split("\r\nMIME-Version")[0].split("Subject: ")[1];
    const words = subjLine.split("\r\n ");
    const decoded = words
      .map((w) => {
        const m = /^=\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=$/.exec(w);
        expect(m).not.toBeNull();
        return Buffer.from(m![1], "base64");
      })
      .reduce((a, b) => Buffer.concat([a, b]));
    expect(decoded.toString("utf8")).toBe(subject);
  });

  it("strips CR/LF from the subject (no header injection)", async () => {
    setGmailEnv();
    mocks.send.mockResolvedValue({ data: { id: "m", threadId: "t" } });
    await new GmailMailer().send({ to: DEMO, subject: "Hi\r\nBcc: x@evil.example", body: "b" });
    const { head } = decodeRaw(mocks.send.mock.calls[0][0].requestBody.raw);
    expect(head.split("\r\n").some((h) => h.startsWith("Bcc:"))).toBe(false);
  });

  it("throws for a disallowed recipient and never calls gmail", async () => {
    setGmailEnv();
    await expect(new GmailMailer().send({ to: "manager@property.example", subject: "s", body: "b" })).rejects.toThrow();
    await expect(new GmailMailer().send({ to: `${DEMO}\r\nBcc: x@evil.example`, subject: "s", body: "b" })).rejects.toThrow();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.gmail).not.toHaveBeenCalled();
  });

  it("readThread maps metadata headers to InboundMessage[]", async () => {
    setGmailEnv();
    mocks.threadsGet.mockResolvedValue({
      data: {
        id: "thr-1",
        messages: [
          {
            id: "m1",
            threadId: "thr-1",
            internalDate: "1765540800000",
            snippet: "Thanks, we will review",
            payload: { headers: [{ name: "from", value: "Manager <m@property.example>" }, { name: "Date", value: "x" }] },
          },
          { id: "m2", threadId: "thr-1", payload: { headers: [{ name: "Date", value: "Fri, 12 Dec 2026 10:00:00 +0000" }] } },
        ],
      },
    });
    const out = await new GmailMailer().readThread("thr-1");
    expect(mocks.threadsGet).toHaveBeenCalledWith({
      userId: "me",
      id: "thr-1",
      format: "metadata",
      metadataHeaders: ["From", "Date"],
    });
    expect(out).toEqual([
      {
        id: "m1",
        threadId: "thr-1",
        from: "Manager <m@property.example>",
        at: new Date(1765540800000).toISOString(),
        snippet: "Thanks, we will review",
      },
      { id: "m2", threadId: "thr-1", from: "", at: "2026-12-12T10:00:00.000Z", snippet: "" },
    ]);
  });
});

describe("upsertEnvLine", () => {
  it("replaces an existing line without touching others", () => {
    const before = "# comment\nGMAIL_CLIENT_ID=abc\nGMAIL_REFRESH_TOKEN=old\nOTHER=1\n";
    expect(upsertEnvLine(before, "GMAIL_REFRESH_TOKEN", "new")).toBe(
      "# comment\nGMAIL_CLIENT_ID=abc\nGMAIL_REFRESH_TOKEN=new\nOTHER=1\n",
    );
  });

  it("appends when missing, handling no trailing newline and empty files", () => {
    expect(upsertEnvLine("A=1", "GMAIL_REFRESH_TOKEN", "x")).toBe("A=1\nGMAIL_REFRESH_TOKEN=x\n");
    expect(upsertEnvLine("", "GMAIL_REFRESH_TOKEN", "x")).toBe("GMAIL_REFRESH_TOKEN=x\n");
  });

  it("preserves CRLF, handles `export`, drops duplicates, ignores similar keys", () => {
    const before = "A=1\r\nGMAIL_REFRESH_TOKEN_OLD=keep\r\nexport GMAIL_REFRESH_TOKEN=old\r\nGMAIL_REFRESH_TOKEN=dup\r\nB=2\r\n";
    expect(upsertEnvLine(before, "GMAIL_REFRESH_TOKEN", "new")).toBe(
      "A=1\r\nGMAIL_REFRESH_TOKEN_OLD=keep\r\nGMAIL_REFRESH_TOKEN=new\r\nB=2\r\n",
    );
  });
});
