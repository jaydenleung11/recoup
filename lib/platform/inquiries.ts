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
import { HttpError } from "../errors";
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

const draftKey = (id: string) => `draft/${id}`;
const approvalKey = (id: string) => `approval/${id}`;
const threadKey = (id: string) => `thread/${id}`;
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
export async function saveDraft(d: InquiryDraft): Promise<void> {
  const draft =
    process.env.ALLOW_REAL_RECIPIENTS === "true"
      ? d
      : { ...d, to: process.env.DEMO_RECIPIENT?.trim() || UNSET_DEMO_RECIPIENT };
  await getStore().set(draftKey(d.id), draft);
}

export async function getDraft(id: string): Promise<InquiryDraft | undefined> {
  return getStore().get<InquiryDraft>(draftKey(id));
}

export async function getThread(id: string): Promise<InquiryThread | undefined> {
  return getStore().get<InquiryThread>(threadKey(id));
}

function fixtureThreads(): InquiryThread[] {
  return loadFixture("demo.inquiries");
}

/** Stored threads, plus the demo fixture threads in "issues" mode (a stored thread wins on id). */
export async function listThreads(mode: FixtureMode): Promise<InquiryThread[]> {
  const store = getStore();
  const keys = await store.list("thread/");
  const stored = (await Promise.all(keys.map((k) => store.get<InquiryThread>(k)))).filter(
    (t): t is InquiryThread => t !== undefined,
  );
  if (mode === "clean") return stored;
  const storedIds = new Set(stored.map((t) => t.id));
  return [...fixtureThreads().filter((t) => !storedIds.has(t.id)), ...stored];
}

/** In-flight approvals per inquiry id in this instance: a concurrent call waits, then re-evaluates. */
const inFlight = new Map<string, Promise<InquiryThread>>();

/** Throws HttpError 404 draft_not_found, 400 recipient_not_allowed, 409 already_sent. */
export async function approveAndSend(id: string, p: ApproveInquiryRequest): Promise<InquiryThread> {
  while (inFlight.has(id)) await inFlight.get(id)!.catch(() => undefined);
  const run = approveOnce(id, p);
  inFlight.set(id, run);
  try {
    return await run;
  } finally {
    if (inFlight.get(id) === run) inFlight.delete(id);
  }
}

async function approveOnce(id: string, p: ApproveInquiryRequest): Promise<InquiryThread> {
  const store = getStore();
  const draft = await getDraft(id);
  if (!draft) throw new HttpError(404, "draft_not_found", `No draft ${id}`);
  if (!allowedRecipient(p.to)) {
    throw new HttpError(400, "recipient_not_allowed", "This recipient is not allowed in demo mode");
  }

  const hash = approvalHash(p);
  const existingApproval = await store.get<Approval>(approvalKey(id));
  const existingThread = await getThread(id);
  let thread: InquiryThread;

  if (existingApproval && isSent(existingApproval, existingThread)) {
    // Never send twice: the same approval returns the thread; different content is refused.
    if (existingThread && (existingApproval.sentHash ?? existingApproval.hash) === hash) return existingThread;
    throw new HttpError(409, "already_sent", "This inquiry was already sent; its content can no longer change");
  }

  if (existingApproval && existingThread) {
    if (existingApproval.hash === hash) {
      // Never sent (failed send, or a crashed one whose marker went stale): retry once per call with gmail.
      if (mailerKind() === "gmail") return sendApproved(existingThread, p);
      return existingThread; // mailto: idempotent
    }
    // Not sent yet (e.g. mailto, or a failed send): the renter re-approved different content.
    await store.set<Approval>(approvalKey(id), { hash, at: now(), to: p.to, subject: p.subject });
    thread = {
      ...existingThread,
      status: "approved",
      to: p.to,
      subject: p.subject,
      approvalHash: hash,
      events: [...existingThread.events, event("approved", "Renter approved the updated inquiry.")],
    };
  } else {
    await store.set<Approval>(approvalKey(id), { hash, at: now(), to: p.to, subject: p.subject });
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
  await store.set(threadKey(id), thread);

  return sendApproved(thread, p);
}

/** Send exactly `p`, only if the stored approval hash (re-read now) matches it. Persists and returns the thread. */
async function sendApproved(thread: InquiryThread, p: ApproveInquiryRequest): Promise<InquiryThread> {
  const store = getStore();
  const email = { to: p.to, subject: p.subject, body: p.body };
  const stored = await store.get<Approval>(approvalKey(thread.id));
  if (!stored || stored.hash !== approvalHash(email)) {
    throw new HttpError(409, "approval_mismatch", "The approved content does not match what would be sent");
  }

  let next: InquiryThread;
  if (mailerKind() === "gmail") {
    await store.set<Approval>(approvalKey(thread.id), { ...stored, sendingAt: now() });
    let threadId: string;
    try {
      ({ threadId } = await getMailer().send(email));
    } catch {
      await store.set<Approval>(approvalKey(thread.id), stored); // clear the sending marker
      const failed: InquiryThread = {
        ...thread,
        status: "failed",
        events: [...thread.events, event("note", "Sending failed. Please try again later.")],
      };
      await store.set(threadKey(thread.id), failed);
      return failed;
    }
    // Delivered: never take the failure branch. If the sent marker can't be written, sendingAt stays set.
    await recordSent(thread.id, stored);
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
  await store.set(threadKey(thread.id), next);
  return next;
}

/** Write the durable sent marker, up to 3 attempts. Throws HttpError 500 send_state_unrecorded if all fail. */
async function recordSent(id: string, stored: Approval): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await getStore().set<Approval>(approvalKey(id), { ...stored, sentAt: now(), sentHash: stored.hash });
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
): Promise<InquiryThread> {
  const thread = (await getThread(id)) ?? fixtureThreads().find((t) => t.id === id);
  if (!thread) throw new HttpError(404, "inquiry_not_found", `No inquiry ${id}`);
  const approval = await getStore().get<Approval>(approvalKey(id));
  if (isSent(approval, thread) && UNSENT.includes(u.status)) {
    throw new HttpError(400, "invalid_transition", `A sent inquiry cannot move back to ${u.status}`);
  }
  if (approval && !approval.sentAt && SENT_OR_BEYOND.includes(u.status)) {
    // The renter marked it sent (mailto path): record the durable sent marker for the approved content.
    await getStore().set<Approval>(approvalKey(id), { ...approval, sentAt: now(), sentHash: approval.hash });
  }
  const next: InquiryThread = {
    ...thread,
    status: u.status,
    ...(u.recovered ? { recovered: u.recovered } : {}),
    events: [...thread.events, event("status_change", u.note ?? `Status changed to ${u.status}.`)],
  };
  await getStore().set(threadKey(id), next);
  return next;
}
