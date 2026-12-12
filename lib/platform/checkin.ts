// lib/platform/checkin.ts (Lane 2, node N6). Scheduled jobs. NEITHER job ever sends email (decision D3).
import type { InquiryDraft, InquiryThread, ISODateTime, Period } from "../contracts";
import { getStore } from "../store";
import { appendThreadEvent, getDraft, getSentAt, getThread, ID_RE, listStoredThreads, saveDraft } from "./inquiries";
import { getMailer } from "./mailer";

const DEFAULT_FOLLOWUP_MINUTES = 3 * 24 * 60;
const FOLLOWUP_SUFFIX = "-f1";

export interface CheckinRecord {
  period: Period;
  createdAt: ISODateTime;
}

function followupMinutes(): number {
  const n = Number(process.env.FOLLOWUP_MINUTES);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_FOLLOWUP_MINUTES;
}

/** The thread is sent, unanswered, has no follow-up yet, and was sent at least FOLLOWUP_MINUTES before `now`. */
async function isDue(t: InquiryThread, scope: string, now: Date): Promise<boolean> {
  // A follow-up gets no follow-up of its own.
  if (t.id.endsWith(FOLLOWUP_SUFFIX)) return false;
  // An id the follow-up draft could not be read or approved under: skip before anything is written.
  if (!ID_RE.test(`${t.id}${FOLLOWUP_SUFFIX}`)) return false;
  if (t.status !== "sent" && t.status !== "awaiting_response") return false;
  if (t.events.some((e) => e.type === "reply" || e.type === "followup")) return false;
  const sentAt = (await getSentAt(t.id, scope)) ?? t.events.find((e) => e.type === "sent")?.at;
  const sentMs = Date.parse(sentAt ?? "");
  // A missing or unparseable time is NaN, which must never count as due.
  if (!Number.isFinite(sentMs) || now.getTime() - sentMs < followupMinutes() * 60_000) return false;
  // Mailto threads have no gmailThreadId, so a reply cannot be detected. They still get a draft, which
  // is acceptable because nothing goes out unless the renter approves it.
  // Gmail: we send at most once per thread, so any further message means the conversation moved on.
  if (t.gmailThreadId && (await getMailer().readThread(t.gmailThreadId)).length > 1) return false;
  return true;
}

function followupDraft(t: InquiryThread): InquiryDraft {
  return {
    id: `${t.id}${FOLLOWUP_SUFFIX}`,
    findingIds: t.findingIds,
    to: t.to,
    // Gmail threads a reply only if the subject matches, so it is set here, where the renter approves it.
    subject: `Re: ${t.subject.replace(/^(\s*re:\s*)+/i, "")}`,
    body: [
      "Hello,",
      "",
      `I'm following up on my earlier message, "${t.subject}". I haven't seen a reply yet.`,
      "Could you please clarify the charges I asked about, or let me know when I can expect a response?",
      "",
      "Thank you",
    ].join("\n"),
    explanation: "No reply has been recorded, so a short follow-up is ready for your review.",
    groundedOk: true,
    generatedBy: "template",
  };
}

/** For sent threads with no reply after FOLLOWUP_MINUTES: save draft <id>-f1 and a followup event, in the thread's scope, at most once. */
export async function runFollowups(now: Date = new Date()): Promise<{ drafted: string[] }> {
  const drafted: string[] = [];
  for (const { thread: listed, scope } of await listStoredThreads()) {
    try {
      if (!(await isDue(listed, scope, now))) continue;
      const draft = followupDraft(listed);
      // Never overwrite an existing draft (a previous run may have stopped before recording the event).
      if (!(await getDraft(draft.id, scope))) await saveDraft(draft, scope);
      // Re-check, in case the status changed meanwhile.
      const thread = await getThread(listed.id, scope);
      if (!thread || !(await isDue(thread, scope, now))) continue;
      await appendThreadEvent(
        listed.id,
        {
          at: now.toISOString(),
          type: "followup",
          summary: `A follow-up draft (${draft.id}) is ready for your review. Nothing has been sent.`,
        },
        scope,
      );
      drafted.push(draft.id);
    } catch {
      // One thread failing (e.g. Gmail read) must not stop the rest; it is retried on the next run.
      console.warn(`[followup] skipped ${listed.id}`);
    }
  }
  return { drafted };
}

/** Write checkin/<period> for the UI. Sends nothing. */
export async function runMonthlyCheckin(now: Date = new Date()): Promise<{ period: string }> {
  const period = now.toISOString().slice(0, 7);
  const key = `checkin/${period}`;
  if (!(await getStore().get<CheckinRecord>(key))) {
    await getStore().set<CheckinRecord>(key, { period, createdAt: now.toISOString() });
  }
  return { period };
}
