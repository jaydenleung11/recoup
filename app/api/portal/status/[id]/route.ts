// GET /api/portal/status/:id (Lane 2, portal-fetch). The job state, plus the handoff url read LIVE from String only while
// the renter needs to sign in. The url is a credential: it is never stored or logged, and only reaches the renter's browser.
import { apiError, handle } from "@/lib/http";
import { getJob, type PortalJob } from "@/lib/portal/job";
import { getStringClient } from "@/lib/portal/string-client";

const NO_STORE = { "cache-control": "no-store" };

async function liveHandoffUrl(job: PortalJob): Promise<string | undefined> {
  if (job.status !== "awaiting_signin" || !job.sessionId || !job.handoffId) return undefined;
  try {
    const h = await getStringClient().getHandoff(job.sessionId, job.handoffId);
    return (h.state === "pending" || h.state === "claimed") && typeof h.url === "string" ? h.url : undefined;
  } catch {
    return undefined; // the next poll tries again
  }
}

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/portal/status/[id]">) => {
  const { id } = await ctx.params;
  const job = await getJob(id);
  if (!job) return apiError(404, "portal_job_not_found", "No such portal job");
  const handoffUrl = await liveHandoffUrl(job);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { sessionId, handoffId, ...publicJob } = job;
  return Response.json({ job: publicJob, ...(handoffUrl ? { handoffUrl } : {}), demo: true }, { headers: NO_STORE });
});
