// lib/platform/mailer.ts (Lane 2, node N4). Mailer seam impls: GmailMailer (real send) and MailtoMailer (no-send fallback).
// Callers must already hold a renter approval whose hash matches exactly what is sent (lib/platform/inquiries.ts enforces it).
// Never log tokens, raw messages, or API responses here.
import { randomUUID } from "node:crypto";
import { auth, gmail, type gmail_v1 } from "@googleapis/gmail";
import type { InboundMessage, OutboundEmail } from "../contracts";
import type { Mailer } from "../seams";

function gmailConfigured(): boolean {
  return Boolean(process.env.GMAIL_CLIENT_ID && process.env.GMAIL_CLIENT_SECRET && process.env.GMAIL_REFRESH_TOKEN);
}

/** GmailMailer when GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN are all set, else MailtoMailer. */
export function getMailer(): Mailer {
  return gmailConfigured() ? new GmailMailer() : new MailtoMailer();
}

export function mailerKind(): "gmail" | "mailto" {
  return gmailConfigured() ? "gmail" : "mailto";
}

/** Only DEMO_RECIPIENT (case-insensitive, trimmed) unless ALLOW_REAL_RECIPIENTS=true. */
export function allowedRecipient(to: string): boolean {
  if (typeof to !== "string" || /[\r\n,]/.test(to)) return false;
  if (process.env.ALLOW_REAL_RECIPIENTS === "true") {
    const t = to.trim();
    return /^[^\s@]+@[^\s@]+$/.test(t);
  }
  const demo = process.env.DEMO_RECIPIENT?.trim().toLowerCase();
  if (!demo) return false;
  return to.trim().toLowerCase() === demo;
}

/** mailto: link for the no-send path (the UI opens it; the renter sends from their own client). */
export function mailtoLink(m: { to: string; subject: string; body: string }): string {
  return `mailto:${encodeURIComponent(m.to.trim())}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
}

/** No-send fallback: never contacts any mail server. */
export class MailtoMailer implements Mailer {
  async send(_m: OutboundEmail): Promise<{ messageId: string; threadId: string }> {
    return { messageId: `mailto-${randomUUID()}`, threadId: `mailto-${randomUUID()}` };
  }
  async readThread(_threadId: string): Promise<InboundMessage[]> {
    return [];
  }
}

// RFC 2047 encoded-word(s) for non-ASCII header values; each word holds <= 45 UTF-8 bytes (60 base64 chars).
function encodeHeaderValue(value: string): string {
  const clean = value.replace(/[\r\n]+/g, " ");
  if (/^[\x20-\x7e]*$/.test(clean)) return clean;
  const words: string[] = [];
  let chunk = "";
  for (const ch of clean) {
    if (Buffer.byteLength(chunk + ch, "utf8") > 45) {
      words.push(chunk);
      chunk = "";
    }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w, "utf8").toString("base64")}?=`).join("\r\n ");
}

/** RFC 2822 message, text/plain UTF-8, base64 body (wrapped at 76). */
export function buildRawMessage(m: { to: string; subject: string; body: string; inReplyTo?: string }): string {
  const body64 = Buffer.from(m.body, "utf8").toString("base64").replace(/.{1,76}/g, "$&\r\n");
  return [
    `To: ${m.to.trim()}`,
    `Subject: ${encodeHeaderValue(m.subject)}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${m.inReplyTo}`, `References: ${m.inReplyTo}`] : []),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    body64,
  ].join("\r\n");
}

export class GmailMailer implements Mailer {
  private client: gmail_v1.Gmail | undefined;

  private gmail(): gmail_v1.Gmail {
    if (!this.client) {
      const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN } = process.env;
      if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET || !GMAIL_REFRESH_TOKEN) throw new Error("Gmail is not configured");
      const oauth = new auth.OAuth2(GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET);
      oauth.setCredentials({ refresh_token: GMAIL_REFRESH_TOKEN });
      this.client = gmail({ version: "v1", auth: oauth });
    }
    return this.client;
  }

  /** RFC Message-ID of the thread's first message; undefined if unreadable or malformed. Never logged. */
  private async originalMessageId(threadId: string): Promise<string | undefined> {
    try {
      const res = await this.gmail().users.threads.get({
        userId: "me",
        id: threadId,
        format: "metadata",
        metadataHeaders: ["Message-ID"],
      });
      const headers = res.data.messages?.[0]?.payload?.headers ?? [];
      const value = headers.find((h) => h.name?.toLowerCase() === "message-id")?.value?.trim();
      // Strict shape: the value is copied into our headers.
      return value && /^<[^<>\s]+>$/.test(value) ? value : undefined;
    } catch {
      return undefined; // still send; Gmail groups by threadId
    }
  }

  async send(m: OutboundEmail): Promise<{ messageId: string; threadId: string }> {
    // Defense in depth: the route already checks, but never send to a disallowed recipient.
    if (!allowedRecipient(m.to)) throw new Error("Recipient not allowed");
    const inReplyTo = m.threadId ? await this.originalMessageId(m.threadId) : undefined;
    const raw = Buffer.from(buildRawMessage({ ...m, inReplyTo }), "utf8").toString("base64url");
    const requestBody: gmail_v1.Schema$Message = { raw };
    if (m.threadId) requestBody.threadId = m.threadId;
    const res = await this.gmail().users.messages.send({ userId: "me", requestBody });
    const { id, threadId } = res.data;
    if (!id || !threadId) throw new Error("Gmail send returned no message id");
    return { messageId: id, threadId };
  }

  async readThread(threadId: string): Promise<InboundMessage[]> {
    const res = await this.gmail().users.threads.get({
      userId: "me",
      id: threadId,
      format: "metadata",
      metadataHeaders: ["From", "Date"],
    });
    return (res.data.messages ?? []).map((msg) => {
      const headers = msg.payload?.headers ?? [];
      const header = (name: string) =>
        headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? "";
      const ms = msg.internalDate ? Number(msg.internalDate) : Date.parse(header("Date"));
      return {
        id: msg.id ?? "",
        threadId: msg.threadId ?? threadId,
        from: header("From"),
        at: new Date(Number.isFinite(ms) ? ms : 0).toISOString(),
        snippet: msg.snippet ?? "",
      };
    });
  }
}
