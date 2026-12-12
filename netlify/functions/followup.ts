// Scheduled function (Lane 2 owns). Prepares follow-up drafts for unanswered inquiries. Never sends email.
import type { Config } from "@netlify/functions";
import { runFollowups } from "../../lib/platform/checkin";

async function followup(_req: Request) {
  const { drafted } = await runFollowups();
  console.log(`[followup] drafts prepared: ${drafted.length}`);
}

export default followup;

export const config: Config = { schedule: "*/5 * * * *" };
