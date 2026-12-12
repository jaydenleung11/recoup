import { runAudit } from "@/lib/detect";
import { getSnapshotFor, handle, ok } from "@/lib/http";
import { AuditResultSchema } from "@/lib/schemas";

export const GET = handle(async (req: Request) => {
  const snapshot = await getSnapshotFor(req);
  return ok(AuditResultSchema, runAudit(snapshot));
});
