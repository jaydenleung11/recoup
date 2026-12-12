// lib/platform/inquiries.ts (Lane 2, node N3). Inquiry drafts, renter approval bound to a hash, send, thread status.
// Semantics: the inquiry id is the draft id. Approve records approval/<id> = hash(to, subject, body), creates thread/<id>,
// and sends only if the stored hash equals the hash of exactly what is sent. Idempotent; a different hash after a send is 409.
import { createHash } from "node:crypto";
import type {
  ApproveInquiryRequest,
  InquiryDraft,
  InquiryEvent,
  InquiryStatus,
  InquiryThread,
  Money,
} from "../contracts";
import { HttpError, isFixtureMode } from "../errors";
import { loadFixture, type FixtureMode } from "../fixtures";
import { getStore } from "../store";
import { allowedRecipient, getMailer, mailerKind } from "./mailer";

/** Placeholder recipient when DEMO_RECIPIENT is unset. allowedRecipient refuses it, so nothing can send. */
export const UNSET_DEMO_RECIPIENT = "demo-recipient-not-set@example.invalid";

interface Approval {
  hash: string;
  at: string;
  to: string;
  subject: string;
  /** Durable sent marker: set when the mailer send succeeds, or when the renter marks a mailto inquiry sent. */
  sentAt?: string;
  sentHash?: string;
  /** Set just before the mailer send; treated as sent by other instances until stale. */
  sendingAt?: string;
}

/** A sending marker older than this is treated as a crashed send that may be retried. */
const SENDING_STALE_MS = 2 * 60 * 1000;

// Scopes. In fixture mode every record is stored under the fixture it was made in ("issues" | "clean"), so a thread
// created or changed under one fixture never shows under the other. Live/upload mode uses scope "" (the plain keys).
// Omitted scope = "" (plain keys; in fixture mode a plain lookup also finds a record under any fixture scope). Keys: <kind>/<id> (scope "") or <kind>/<scope>/<id>. Reads fall back from the scoped key to the plain key.
//
// Helpers for other lanes (netlify/functions followups):
//   scopeOf(mode: FixtureMode): string                                    effective scope for a request's fixture mode
//   listStoredThreads(): Promise<{ thread: InquiryThread; scope: string }[]>   every stored thread, never fixture ones
//   getSentAt(id: string, scope?: string): Promise<string | undefined>    durable approval sentAt
//   appendThreadEvent(id, event: InquiryEvent, scope?): Promise<InquiryThread | undefined>   re-read, append, save; status unchanged
//   saveDraft(d: InquiryDraft, scope?: string): Promise<void>   (default: plain key; getDraft falls back to it)
//   getDraft(id: string, scope?: string): Promise<InquiryDraft | undefined>
//   getThread(id: string, scope?: string): Promise<InquiryThread | undefined>
const scoped = (kind: string, id: string, scope: string) => (scope ? `${kind}/${scope}/${id}` : `${kind}/${id}`);
const draftKey = (id: string, scope = "") => scoped("draft", id, scope);
const approvalKey = (id: string, scope = "") => scoped("approval", id, scope);
const threadKey = (id: string, scope = "") => scoped("thread", id, scope);

/** Effective storage scope for a request: the fixture in fixture mode, "" otherwise. */
/** Ids are server-generated (uuids, <fixtureId>-<hex>, <threadId>-f1). Anything else never reaches a store key. */
export const ID_RE = /^[A-Za-z0-9-]{1,100}$/;
export const isValidId = (id: string): boolean => ID_RE.test(id);

export function scopeOf(mode: FixtureMode): string {
  return isFixtureMode() ? mode : "";
}

/**
 * Why a plain ("") lookup in fixture mode also tries "issues" and "clean": library callers that pass no scope (the
 * followup function, direct lib use) hold an id but not a request, and must still find the record wherever the route
 * stored it. That is safe only because NO ROUTE ever passes "": every route derives its scope with
 * scopeOf(fixtureMode(req)), which is "issues" or "clean" in fixture mode, so a request's lookup is [its scope, plain]
 * and can never read the other fixture's record. Keep it that way: a new route must pass scopeOf(mode), never omit it.
 * In live/upload mode scopeOf is "" and there are no fixture scopes to look into.
 */
/**
 * Scopes to look in. A fixture scope ("issues"/"clean") sees ONLY its own records: plain keys are never visible to a
 * fixture request. A plain lookup ("") reads plain keys, and in fixture mode also each fixture scope.
 */
function lookupScopes(scope: string): string[] {
  if (scope) return [scope];
  return isFixtureMode() ? ["", "issues", "clean"] : [""];
}

async function getScoped<T>(kind: string, id: string, scope: string): Promise<T | undefined> {
  if (!isValidId(id)) return undefined;
  const store = getStore();
  for (const s of lookupScopes(scope)) {
    const v = await store.get<T>(scoped(kind, id, s));
    if (v !== undefined) return v;
  }
  return undefined;
}

/** The scope an existing thread/approval for `id` lives in (so writes update it in place), else `scope`. */
async function homeScope(id: string, scope: string): Promise<string> {
  if (!isValidId(id)) return scope;
  const store = getStore();
  for (const s of lookupScopes(scope)) {
    if ((await store.get(scoped("thread", id, s))) !== undefined || (await store.get(scoped("approval", id, s))) !== undefined) {
      return s;
    }
  }
  return scope;
}
const now = () => new Date().toISOString();
const event = (type: InquiryEvent["type"], summary: string): InquiryEvent => ({ at: now(), type, summary });

/** Statuses at or after a send: the approved content can no longer change. */
const SENT_OR_BEYOND: InquiryStatus[] = ["sent", "awaiting_response", "under_review", "resolved", "closed"];
/** Statuses a sent inquiry may not move back to. */
const UNSENT: InquiryStatus[] = ["drafted", "approved", "failed"];

/** Sent is decided from facts a status PATCH cannot undo: the approval's sentAt, a Gmail thread id, or a sent event. */
function isSent(a: Approval | undefined, t: InquiryThread | undefined): boolean {
  return (
    !!a?.sentAt ||
    (!!a?.sendingAt && Date.now() - Date.parse(a.sendingAt) < SENDING_STALE_MS) ||
    !!t?.gmailThreadId ||
    !!t?.events.some((e) => e.type === "sent") ||
    (!!t && SENT_OR_BEYOND.includes(t.status))
  );
}

/** sha256 hex of JSON.stringify([to.trim().toLowerCase(), subject, body]). */
export function approvalHash(p: ApproveInquiryRequest): string {
  return createHash("sha256")
    .update(JSON.stringify([p.to.trim().toLowerCase(), p.subject, p.body]))
    .digest("hex");
}

/** Store draft/<id>. When real recipients aren't allowed, `to` is forced to DEMO_RECIPIENT first. */
export async function saveDraft(d: InquiryDraft, scope = ""): Promise<void> {
  const draft =
    process.env.ALLOW_REAL_RECIPIENTS === "true"
      ? d
      : { ...d, to: process.env.DEMO_RECIPIENT?.trim() || UNSET_DEMO_RECIPIENT };
  await getStore().set(draftKey(d.id, scope), draft);
}

export async function getDraft(id: string, scope = ""): Promise<InquiryDraft | undefined> {
  return getScoped<InquiryDraft>("draft", id, scope);
}

export async function getThread(id: string, scope = ""): Promise<InquiryThread | undefined> {
  return getScoped<InquiryThread>("thread", id, scope);
}

/** A thread for a request: the stored one, else (fixture mode, not ?fixture=clean) the demo fixture thread. */
export async function findThread(id: string, scope: string): Promise<InquiryThread | undefined> {
  if (!isValidId(id)) return undefined;
  return (await getThread(id, scope)) ?? (isFixtureMode() && scope !== "clean" ? fixtureThreads().find((t) => t.id === id) : undefined);
}

/** Every stored thread across all scopes (never fixture threads), each with its scope. */
export async function listStoredThreads(): Promise<{ thread: InquiryThread; scope: string }[]> {
  const store = getStore();
  const out: { thread: InquiryThread; scope: string }[] = [];
  for (const key of await store.list("thread/")) {
    const parts = key.split("/"); // thread/<id> or thread/<scope>/<id>
    const t = await store.get<InquiryThread>(key);
    if (t) out.push({ thread: t, scope: parts.length > 2 ? parts[1] : "" });
  }
  return out;
}

export async function getSentAt(id: string, scope = ""): Promise<string | undefined> {
  return (await getScoped<Approval>("approval", id, scope))?.sentAt;
}

/** Re-read the thread, append one event, save it in the same scope. Status is never changed. */
export async function appendThreadEvent(id: string, e: InquiryEvent, requested = ""): Promise<InquiryThread | undefined> {
  const scope = await homeScope(id, requested);
  const thread = await getThread(id, scope);
  if (!thread) return undefined;
  const next = { ...thread, events: [...thread.events, e] };
  await getStore().set(threadKey(id, scope), next);
  return next;
}

function fixtureThreads(): InquiryThread[] {
  return loadFixture("demo.inquiries");
}

/**
 * Threads visible for a request. Live/upload: stored threads only. Fixture mode: threads stored under this fixture
 * (plus plain-key ones), and the demo fixture threads under "issues"; a stored thread wins on id.
 */
export async function listThreads(mode: FixtureMode): Promise<InquiryThread[]> {
  const scope = scopeOf(mode);
  const stored = (await listStoredThreads()).filter((x) => x.scope === scope).map((x) => x.thread);
  if (!isFixtureMode() || mode === "clean") return stored;
  const storedIds = new Set(stored.map((t) => t.id));
  return [...fixtureThreads().filter((t) => !storedIds.has(t.id)), ...stored];
}

/** A thread that blocks a new inquiry for its finding and counts as active: not terminal and not failed. */
export const isOpenThread = (t: InquiryThread): boolean => !["resolved", "closed", "failed"].includes(t.status);

/** In-flight approvals per inquiry id in this instance: a concurrent call waits, then re-evaluates. */
const inFlight = new Map<string, Promise<InquiryThread>>();
const flightKey = (id: string, scope: string) => `${scope}|${id}`;

/** Throws HttpError 404 draft_not_found, 400 recipient_not_allowed, 409 already_sent. */
export async function approveAndSend(id: string, p: ApproveInquiryRequest, scope = ""): Promise<InquiryThread> {
  const fk = flightKey(id, scope);
  while (inFlight.has(fk)) await inFlight.get(fk)!.catch(() => undefined);
  const run = approveOnce(id, p, scope);
  inFlight.set(fk, run);
  try {
    return await run;
  } finally {
    if (inFlight.get(fk) === run) inFlight.delete(fk);
  }
}

async function approveOnce(id: string, p: ApproveInquiryRequest, requested: string): Promise<InquiryThread> {
  if (!isValidId(id)) throw new HttpError(404, "draft_not_found", "No such draft");
  const scope = await homeScope(id, requested);
  const store = getStore();
  const draft = await getDraft(id, scope);
  if (!draft) throw new HttpError(404, "draft_not_found", `No draft ${id}`);
  if (!allowedRecipient(p.to)) {
    throw new HttpError(400, "recipient_not_allowed", "This recipient is not allowed in demo mode");
  }

  const hash = approvalHash(p);
  const existingApproval = await getScoped<Approval>("approval", id, scope);
  const existingThread = await getThread(id, scope);
  let thread: InquiryThread;

  if (!existingApproval && !/-f1$/.test(id)) {
    // (A follow-up `<parentId>-f1` continues its own parent inquiry, so it is exempt.)
    // A second draft for a finding that already has an open inquiry must not send a second email. Checked before
    // anything is written, so a rejected approval leaves nothing behind. Only stored threads count (not demo ones).
    const wanted = new Set(draft.findingIds);
    const covering = (await listStoredThreads()).find(
      (x) => x.scope === scope && x.thread.id !== id && isOpenThread(x.thread) && x.thread.findingIds.some((f) => wanted.has(f)),
    );
    if (covering) {
      throw new HttpError(409, "inquiry_exists", `An open inquiry (${covering.thread.id}) already covers this finding`);
    }
  }

  if (existingApproval && isSent(existingApproval, existingThread)) {
    // Never send twice: the same approval returns the thread; different content is refused.
    if (existingThread && (existingApproval.sentHash ?? existingApproval.hash) === hash) return existingThread;
    throw new HttpError(409, "already_sent", "This inquiry was already sent; its content can no longer change");
  }

  if (existingApproval && existingThread) {
    if (existingApproval.hash === hash) {
      // Never sent (failed send, or a crashed one whose marker went stale): retry once per call with gmail.
      if (mailerKind() === "gmail") return sendApproved(existingThread, p, scope);
      return existingThread; // mailto: idempotent
    }
    // Not sent yet (e.g. mailto, or a failed send): the renter re-approved different content.
    await store.set<Approval>(approvalKey(id, scope), { hash, at: now(), to: p.to, subject: p.subject });
    thread = {
      ...existingThread,
      status: "approved",
      to: p.to,
      subject: p.subject,
      approvalHash: hash,
      events: [...existingThread.events, event("approved", "Renter approved the updated inquiry.")],
    };
  } else {
    await store.set<Approval>(approvalKey(id, scope), { hash, at: now(), to: p.to, subject: p.subject });
    thread = {
      id,
      findingIds: draft.findingIds,
      status: "approved",
      to: p.to,
      subject: p.subject,
      approvalHash: hash,
      events: [event("drafted", "Inquiry drafted."), event("approved", "Renter approved the inquiry.")],
    };
  }
  await store.set(threadKey(id, scope), thread);

  return sendApproved(thread, p, scope);
}

/** Send exactly `p`, only if the stored approval hash (re-read now) matches it. Persists and returns the thread. */
async function sendApproved(thread: InquiryThread, p: ApproveInquiryRequest, scope: string): Promise<InquiryThread> {
  const store = getStore();
  const email: { to: string; subject: string; body: string; threadId?: string } = {
    to: p.to,
    subject: p.subject,
    body: p.body,
  };
  // A follow-up (`<parentId>-f1`) goes into the parent's Gmail thread, read from the same scope (never another fixture's).
  // threadId is not part of the approval hash: that covers to/subject/body only.
  if (/-f1$/.test(thread.id)) {
    const parentThread = (await getThread(thread.id.slice(0, -3), scope))?.gmailThreadId;
    if (parentThread) email.threadId = parentThread;
  }
  const stored = await getScoped<Approval>("approval", thread.id, scope);
  if (!stored || stored.hash !== approvalHash(email)) {
    throw new HttpError(409, "approval_mismatch", "The approved content does not match what would be sent");
  }

  let next: InquiryThread;
  if (mailerKind() === "gmail") {
    await store.set<Approval>(approvalKey(thread.id, scope), { ...stored, sendingAt: now() });
    let threadId: string;
    try {
      ({ threadId } = await getMailer().send(email));
    } catch {
      await store.set<Approval>(approvalKey(thread.id, scope), stored); // clear the sending marker
      const failed: InquiryThread = {
        ...thread,
        status: "failed",
        events: [...thread.events, event("note", "Sending failed. Please try again later.")],
      };
      await store.set(threadKey(thread.id, scope), failed);
      return failed;
    }
    // Delivered: never take the failure branch. If the sent marker can't be written, sendingAt stays set.
    await recordSent(thread.id, stored, scope);
    next = {
      ...thread,
      status: "sent",
      gmailThreadId: threadId,
      events: [...thread.events, event("sent", "Inquiry sent to the property manager.")],
    };
  } else {
    next = {
      ...thread,
      events: [
        ...thread.events,
        event("note", "A mailto link was prepared. Send it from your email client, then mark the inquiry as sent."),
      ],
    };
  }
  await store.set(threadKey(thread.id, scope), next);
  return next;
}

/** Write the durable sent marker, up to 3 attempts. Throws HttpError 500 send_state_unrecorded if all fail. */
async function recordSent(id: string, stored: Approval, scope: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await getStore().set<Approval>(approvalKey(id, scope), { ...stored, sentAt: now(), sentHash: stored.hash });
      return;
    } catch {
      // retry
    }
  }
  throw new HttpError(500, "send_state_unrecorded", "The inquiry was sent, but its status could not be saved yet");
}

/** Throws HttpError 404 inquiry_not_found, 400 invalid_transition. Appends a status_change event. */
export async function updateStatus(
  id: string,
  u: { status: InquiryStatus; note?: string; recovered?: Money },
  requestedScope = "",
): Promise<InquiryThread> {
  if (!isValidId(id)) throw new HttpError(404, "inquiry_not_found", "No such inquiry");
  const thread = await findThread(id, requestedScope);
  const scope = await homeScope(id, requestedScope);
  if (!thread) throw new HttpError(404, "inquiry_not_found", `No inquiry ${id}`);
  const approval = await getScoped<Approval>("approval", id, scope);
  if (isSent(approval, thread) && UNSENT.includes(u.status)) {
    throw new HttpError(400, "invalid_transition", `A sent inquiry cannot move back to ${u.status}`);
  }
  if (approval && !approval.sentAt && SENT_OR_BEYOND.includes(u.status)) {
    // The renter marked it sent (mailto path): record the durable sent marker for the approved content.
    await getStore().set<Approval>(approvalKey(id, scope), { ...approval, sentAt: now(), sentHash: approval.hash });
  }
  const next: InquiryThread = {
    ...thread,
    status: u.status,
    ...(u.recovered ? { recovered: u.recovered } : {}),
    events: [...thread.events, event("status_change", u.note ?? `Status changed to ${u.status}.`)],
  };
  await getStore().set(threadKey(id, scope), next);
  return next;
}
