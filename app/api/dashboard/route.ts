import { runAudit } from "@/lib/detect";
import { fixtureMode } from "@/lib/fixtures";
import { getSnapshotFor, handle, ok } from "@/lib/http";
import { deriveDashboard } from "@/lib/platform/dashboard";
import { listThreads } from "@/lib/platform/inquiries";
import { DashboardSummarySchema } from "@/lib/schemas";

// Reads the request (fixture mode from req.url / cookie), so this handler is per-request dynamic without connection().
export const GET = handle(async (req: Request) => {
  const snapshot = await getSnapshotFor(req);
  const threads = await listThreads(fixtureMode(req));
  return ok(DashboardSummarySchema, deriveDashboard(runAudit(snapshot), snapshot, threads));
});
