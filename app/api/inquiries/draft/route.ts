import { randomBytes } from "node:crypto";
import { runAudit } from "@/lib/detect";
import { draftInquiry } from "@/lib/explain";
import { fixtureMode } from "@/lib/fixtures";
import { apiError, getSnapshotFor, handle, ok, readJson } from "@/lib/http";
import { getDraft, listThreads, saveDraft, scopeOf } from "@/lib/platform/inquiries";
import { DraftRequestSchema, InquiryDraftSchema } from "@/lib/schemas";

const TERMINAL = ["resolved", "closed"];

export const POST = handle(async (req: Request) => {
  const { findingIds } = await readJson(req, DraftRequestSchema);
  const mode = fixtureMode(req);
  const snapshot = await getSnapshotFor(req);
  const findings = runAudit(snapshot).findings.filter((f) => findingIds.includes(f.id));
  if (findings.length === 0) return apiError(404, "finding_not_found", "None of the findingIds exist");

  // One open inquiry per finding: refuse to draft a second while a non-terminal thread covers any of them.
  const wanted = new Set(findings.map((f) => f.id));
  const existing = (await listThreads(mode)).find(
    (t) => !TERMINAL.includes(t.status) && t.findingIds.some((id) => wanted.has(id)),
  );
  if (existing) {
    return apiError(409, "inquiry_exists", `An open inquiry (${existing.id}) already covers this finding`);
  }

  const generated = await draftInquiry(findings, snapshot);
  // Fixture drafts all share one id: give each draft its own, fixed for its whole lifecycle (approve uses this id).
  const draft = { ...generated, id: `${generated.id}-${randomBytes(4).toString("hex")}` };
  const scope = scopeOf(mode);
  await saveDraft(draft, scope);
  // Return the stored draft: `to` may have been rewritten to DEMO_RECIPIENT, so the renter approves what will be sent.
  return ok(InquiryDraftSchema, (await getDraft(draft.id, scope)) ?? draft);
});
