// lib/platform/checkin.ts (Lane 2, node N6). Scheduled jobs. NEITHER job ever sends email (decision D3).
import type { InquiryDraft, InquiryThread, ISODateTime, Period } from "../contracts";
import { getStore } from "../store";
import { getDraft, getThread, saveDraft } from "./inquiries";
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
async function isDue(t: InquiryThread, now: Date): Promise<boolean> {
  // A follow-up gets no follow-up of its own.
  if (t.id.endsWith(FOLLOWUP_SUFFIX)) return false;
  if (t.status !== "sent" && t.status !== "awaiting_response") return false;
  if (t.events.some((e) => e.type === "reply" || e.type === "followup")) return false;
  const approval = await getStore().get<{ sentAt?: string }>(`approval/${t.id}`);
  const sentAt = approval?.sentAt ?? t.events.find((e) => e.type === "sent")?.at;
  if (!sentAt || now.getTime() - Date.parse(sentAt) < followupMinutes() * 60_000) return false;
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

/** For sent threads with no reply after FOLLOWUP_MINUTES: create draft/<id>-f1 and a followup event, at most once per thread. */
export async function runFollowups(now: Date = new Date()): Promise<{ drafted: string[] }> {
  const drafted: string[] = [];
  for (const key of await getStore().list("thread/")) {
    try {
      const listed = await getStore().get<InquiryThread>(key);
      if (!listed || !(await isDue(listed, now))) continue;
      const draft = followupDraft(listed);
      // Never overwrite an existing draft (a previous run may have stopped before recording the event).
      if (!(await getDraft(draft.id))) await saveDraft(draft);
      // Re-read so a status change made meanwhile is not overwritten.
      const thread = await getThread(listed.id);
      if (!thread || !(await isDue(thread, now))) continue;
      await getStore().set<InquiryThread>(key, {
        ...thread,
        events: [
          ...thread.events,
          {
            at: now.toISOString(),
            type: "followup",
            summary: `A follow-up draft (${draft.id}) is ready for your review. Nothing has been sent.`,
          },
        ],
      });
      drafted.push(draft.id);
    } catch {
      // One thread failing (e.g. Gmail read) must not stop the rest; it is retried on the next run.
      console.warn(`[followup] skipped ${key}`);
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
