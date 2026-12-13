// POST /api/portal/start (Lane 2, portal-fetch). Creates a portal job and triggers the background run; returns at once.
// It never creates a String session: the background function does, so nothing here waits for the renter to sign in.
// MOCK PORTAL ONLY: an explicit portalUrl must be the demo portal on this deployment; the run always opens its login page.
import { z } from "zod";
import { apiError, handle, readJson } from "@/lib/http";
import { allowedPortalHost, assertAllowedPortalUrl } from "@/lib/portal/allowlist";
import { PortalError } from "@/lib/portal/errors";
import { activeJob, createJob } from "@/lib/portal/job";

const StartSchema = z.object({ portalUrl: z.string().max(2048).optional() }).strict();

export const POST = handle(async (req: Request) => {
  const { portalUrl } = await readJson(req, StartSchema);
  const self = new URL(req.url); // this deployment: on a deploy preview process.env.URL is PRODUCTION's url
  if (portalUrl !== undefined) {
    try {
      assertAllowedPortalUrl(portalUrl, allowedPortalHost(self.host));
    } catch (err) {
      if (err instanceof PortalError) return apiError(400, err.code, "Only the demo portal is supported");
      throw err;
    }
  }
  if (!process.env.STRING_API_KEY) {
    return apiError(503, "portal_unavailable", "Portal fetch isn't available right now. Please upload your invoice manually.");
  }
  if (await activeJob()) return apiError(409, "portal_job_active", "A portal fetch is already running");

  const job = await createJob();
  // process.env.URL is set on Netlify (absent locally and in tests). Trigger THIS deployment's function, not URL's.
  if (process.env.URL) {
    try {
      // Background functions answer 202 at once; the short timeout keeps start well under a second regardless.
      await fetch(`${self.origin}/api/background/portal-fetch`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: job.id }),
        signal: AbortSignal.timeout(700),
      });
    } catch {
      // The job stays queued and goes stale after 15 minutes; the renter can upload manually.
    }
  }
  return Response.json({ jobId: job.id, status: job.status }, { status: 202 });
});
