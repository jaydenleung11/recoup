// lib/platform/inquiries.ts (Lane 2, node N3). Inquiry drafts, renter approval bound to a hash, send, thread status.
// Semantics: the inquiry id is the draft id. Approve records approval/<id> = hash(to, subject, body), creates thread/<id>,
// and sends only if the stored hash equals the hash of exactly what is sent. Idempotent; a different hash after a send is 409.
import type { ApproveInquiryRequest, InquiryDraft, InquiryStatus, InquiryThread, Money } from "../contracts";
import { NotImplemented } from "../errors";
import type { FixtureMode } from "../fixtures";

/** sha256 hex of JSON.stringify([to.trim().toLowerCase(), subject, body]). */
export function approvalHash(_p: ApproveInquiryRequest): string {
  throw new NotImplemented(2, "approvalHash (node N3)");
}

/** Store draft/<id>. When real recipients aren't allowed, `to` is forced to DEMO_RECIPIENT first. */
export async function saveDraft(_d: InquiryDraft): Promise<void> {
  throw new NotImplemented(2, "saveDraft (node N3)");
}

export async function getDraft(_id: string): Promise<InquiryDraft | undefined> {
  throw new NotImplemented(2, "getDraft (node N3)");
}

export async function getThread(_id: string): Promise<InquiryThread | undefined> {
  throw new NotImplemented(2, "getThread (node N3)");
}

/** Stored threads, plus the demo fixture threads in "issues" mode (a stored thread wins on id). */
export async function listThreads(_mode: FixtureMode): Promise<InquiryThread[]> {
  throw new NotImplemented(2, "listThreads (node N3)");
}

/** Throws HttpError 404 draft_not_found, 400 recipient_not_allowed, 409 already_sent. */
export async function approveAndSend(_id: string, _p: ApproveInquiryRequest): Promise<InquiryThread> {
  throw new NotImplemented(2, "approveAndSend (node N3)");
}

/** Throws HttpError 404 inquiry_not_found. Appends a status_change event. */
export async function updateStatus(
  _id: string,
  _u: { status: InquiryStatus; note?: string; recovered?: Money },
): Promise<InquiryThread> {
  throw new NotImplemented(2, "updateStatus (node N3)");
}
