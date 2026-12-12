// Scheduled function (Lane 2 owns). Records the monthly Rent Check-in for the UI. Never sends email.
import type { Config } from "@netlify/functions";
import { runMonthlyCheckin } from "../../lib/platform/checkin";

async function monthlyCheckin(_req: Request) {
  const { period } = await runMonthlyCheckin();
  console.log(`[monthly-checkin] recorded ${period}`);
}

export default monthlyCheckin;

export const config: Config = { schedule: "0 14 2 * *" };
