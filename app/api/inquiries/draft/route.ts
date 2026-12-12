import { runAudit } from "@/lib/detect";
import { draftInquiry } from "@/lib/explain";
import { apiError, getSnapshotFor, handle, ok, readJson } from "@/lib/http";
import { getDraft, saveDraft } from "@/lib/platform/inquiries";
import { DraftRequestSchema, InquiryDraftSchema } from "@/lib/schemas";

export const POST = handle(async (req: Request) => {
  const { findingIds } = await readJson(req, DraftRequestSchema);
  const snapshot = await getSnapshotFor(req);
  const findings = runAudit(snapshot).findings.filter((f) => findingIds.includes(f.id));
  if (findings.length === 0) return apiError(404, "finding_not_found", "None of the findingIds exist");
  const draft = await draftInquiry(findings, snapshot);
  await saveDraft(draft);
  // Return the stored draft: `to` may have been rewritten to DEMO_RECIPIENT, so the renter approves what will be sent.
  return ok(InquiryDraftSchema, (await getDraft(draft.id)) ?? draft);
});
