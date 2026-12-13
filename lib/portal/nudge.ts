// lib/portal/nudge.ts (Lane 2, portal-fetch). "Your invoice is due": an in-app nudge record, portal-nudge/<YYYY-MM>.
// Email is OFF unless PORTAL_NUDGE_EMAIL === "true", and even then it goes only to DEMO_RECIPIENT.
import { getSnapshotFor } from "../platform/snapshot";
import { getMailer } from "../platform/mailer";
import { getStore } from "../store";

export interface PortalNudge {
  period: string;
  dueDate: string;
  createdAt: string;
  channel: "in-app";
}

const NUDGE_WINDOW_DAYS = 3;
const DAY_MS = 86_400_000;
const dateOnly = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** The next due date on or after `today`, from PORTAL_NUDGE_DATE or the latest invoice's due day. */
async function nextDueDate(today: number): Promise<string | undefined> {
  const override = process.env.PORTAL_NUDGE_DATE?.trim();
  if (override && /^\d{4}-\d{2}-\d{2}$/.test(override)) return override;
  let invoices;
  try {
    invoices = (await getSnapshotFor(new Request("http://portal-nudge.internal/"))).invoices;
  } catch {
    return undefined; // no snapshot yet (e.g. upload mode without a lease): nothing to nudge about
  }
  const latest = [...invoices].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).pop();
  if (!latest) return undefined;
  const dueDay = Number(latest.dueDate.slice(8, 10));
  const t = new Date(today);
  for (let m = 0; m < 2; m++) {
    const y = t.getUTCFullYear();
    const mo = t.getUTCMonth() + m;
    const lastDay = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
    const due = Date.UTC(y, mo, Math.min(dueDay, lastDay));
    if (due >= today) return iso(due);
  }
  return undefined;
}

export async function runPortalNudge(now: Date = new Date()): Promise<{ nudged: boolean; period?: string; emailed: boolean }> {
  const today = dateOnly(now);
  const dueDate = await nextDueDate(today);
  if (!dueDate) return { nudged: false, emailed: false };
  const days = Math.round((Date.parse(`${dueDate}T00:00:00Z`) - today) / DAY_MS);
  if (days < 0 || days > NUDGE_WINDOW_DAYS) return { nudged: false, emailed: false };

  const period = dueDate.slice(0, 7);
  const store = getStore();
  const key = `portal-nudge/${period}`;
  if (await store.get(key)) return { nudged: false, period, emailed: false }; // once per period
  const nudge: PortalNudge = { period, dueDate, createdAt: new Date().toISOString(), channel: "in-app" };
  await store.set(key, nudge);

  let emailed = false;
  const demo = process.env.DEMO_RECIPIENT?.trim();
  if (process.env.PORTAL_NUDGE_EMAIL === "true" && demo) {
    try {
      await getMailer().send({
        to: demo,
        subject: `Your rent invoice is due ${dueDate}`,
        body: `Your rent invoice for ${period} is due ${dueDate}. Open Recoup to fetch it from your portal or upload it, and check your charges.`,
      });
      emailed = true;
    } catch {
      console.error("[portal-nudge] email failed");
    }
  }
  return { nudged: true, period, emailed };
}
