import { runAudit } from "@/lib/detect";
import { draftInquiry } from "@/lib/explain";
import { apiError, getSnapshotFor, handle, ok } from "@/lib/http";
import { DraftRequestSchema, InquiryDraftSchema } from "@/lib/schemas";

export const POST = handle(async (req: Request) => {
  const { findingIds } = DraftRequestSchema.parse(await req.json());
  const snapshot = await getSnapshotFor(req);
  const findings = runAudit(snapshot).findings.filter((f) => findingIds.includes(f.id));
  if (findings.length === 0) return apiError(404, "finding_not_found", "None of the findingIds exist");
  return ok(InquiryDraftSchema, await draftInquiry(findings, snapshot));
});
