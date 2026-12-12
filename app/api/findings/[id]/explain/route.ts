import { runAudit } from "@/lib/detect";
import { explainFinding } from "@/lib/explain";
import { apiError, getSnapshotFor, handle, ok } from "@/lib/http";
import { ExplainResponseSchema } from "@/lib/schemas";

export const GET = handle(async (req: Request, ctx: RouteContext<"/api/findings/[id]/explain">) => {
  const { id } = await ctx.params;
  const snapshot = await getSnapshotFor(req);
  const finding = runAudit(snapshot).findings.find((f) => f.id === id);
  if (!finding) return apiError(404, "finding_not_found", `No finding ${id}`);
  return ok(ExplainResponseSchema, { explanation: await explainFinding(finding, snapshot) });
});
