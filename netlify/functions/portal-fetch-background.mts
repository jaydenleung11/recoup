// Background function (Lane 2, portal-fetch). Holds the CDP connection for one portal run (at most 15 min on Netlify;
// the run's own 12 min deadline and the 13 min String session end first, so teardown always runs).
// Netlify retries a background function that throws, so bad input is dropped and runPortalJob never throws.
import type { Config } from "@netlify/functions";
import { z } from "zod";
import { runPortalJob } from "../../lib/portal/run";

const BodySchema = z.object({ jobId: z.uuid() });

export default async function portalFetchBackground(req: Request): Promise<void> {
  const body = BodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    console.warn("[portal-fetch] ignored an invalid request");
    return;
  }
  // The host this request reached is this deployment (on a preview, process.env.URL is production).
  await runPortalJob(body.data.jobId, { host: new URL(req.url).host }); // a job runs once: a second trigger for the same job does nothing
}

export const config: Config = { background: true, path: "/api/background/portal-fetch" };
