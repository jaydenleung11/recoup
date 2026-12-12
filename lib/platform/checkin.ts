// lib/platform/checkin.ts (Lane 2, node N6, wave 2). Scheduled jobs. NEITHER job ever sends email (decision D3).
import { NotImplemented } from "../errors";

/** For sent threads with no reply after FOLLOWUP_MINUTES: create draft/<id>-f1 and a followup event, at most once per thread. */
export async function runFollowups(_now?: Date): Promise<{ drafted: string[] }> {
  throw new NotImplemented(2, "runFollowups (node N6)");
}

/** Write checkin/<period> for the UI. Sends nothing. */
export async function runMonthlyCheckin(_now?: Date): Promise<{ period: string }> {
  throw new NotImplemented(2, "runMonthlyCheckin (node N6)");
}
