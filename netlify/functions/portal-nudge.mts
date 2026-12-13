// Scheduled function (Lane 2, portal-fetch). Daily: writes the in-app "invoice due" nudge when one is due within 3 days.
// Email stays OFF unless PORTAL_NUDGE_EMAIL=true, and then goes only to DEMO_RECIPIENT.
import type { Config } from "@netlify/functions";
import { runPortalNudge } from "../../lib/portal/nudge";

export default async function portalNudge(_req: Request): Promise<void> {
  const res = await runPortalNudge();
  console.log(`[portal-nudge] nudged=${res.nudged} emailed=${res.emailed}${res.period ? ` period=${res.period}` : ""}`);
}

export const config: Config = { schedule: "17 13 * * *" };
