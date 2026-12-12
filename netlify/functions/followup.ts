// Scheduled function (Lane 2 owns). TODO(lane2): send ONE follow-up on sent threads with no reply after
// FOLLOWUP_MINUTES, only to DEMO_RECIPIENT unless ALLOW_REAL_RECIPIENTS=true. Stub: logs only.
import type { Config } from "@netlify/functions";

async function followup(_req: Request) {
  console.log("[followup] stub run: no follow-ups sent");
}

export default followup;

export const config: Config = { schedule: "*/5 * * * *" };
