// Scheduled function (Lane 2 owns). TODO(lane2): monthly Rent Check-in nudge (retention loop). Stub: logs only.
import type { Config } from "@netlify/functions";

async function monthlyCheckin(_req: Request) {
  console.log("[monthly-checkin] stub run: no check-ins sent");
}

export default monthlyCheckin;

export const config: Config = { schedule: "0 14 2 * *" };
