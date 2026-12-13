// lib/portal/pipeline.ts (Lane 2, portal-fetch). The fetched PDF joins the EXISTING path: createUpload -> runExtraction ->
// runAudit -> draftInquiry -> saveDraft, the same calls POST /api/inquiries/draft makes. It stops at a draft: approval and
// sending stay with the renter (approveAndSend is never called here). Detection stays in lib/detect.
import { randomBytes } from "node:crypto";
import { runAudit } from "../detect";
import { HttpError, isFixtureMode } from "../errors";
import { draftInquiry } from "../explain";
import type { FixtureMode } from "../fixtures";
import { getSnapshotFor } from "../platform/snapshot";
import { isOpenThread, listThreads, saveDraft, scopeOf } from "../platform/inquiries";
import { createUpload, runExtraction } from "../platform/uploads";
import { PortalError } from "./errors";

export type AuditOutcome = { outcome: "drafted"; draftId: string; findingIds: string[] } | { outcome: "nothing_found" };

/** Store the PDF as an invoice upload and extract it in-process (we already run in a background function). */
export async function ingestPortalPdf(i: {
  bytes: Uint8Array;
  fileName: string;
}): Promise<{ uploadId: string; extractionSource: "pdf" | "fixture" }> {
  // Read the mode first: in fixture mode runExtraction returns fixture data and never reads these bytes.
  const extractionSource = isFixtureMode() ? "fixture" : "pdf";
  const upload = await createUpload({ fileName: i.fileName, mimeType: "application/pdf", bytes: i.bytes, kind: "invoice" });
  const job = await runExtraction(upload.id); // never throws; a NotImplemented extractor is recorded as failed
  if (job.status !== "done") throw new PortalError("extraction_failed");
  return { uploadId: upload.id, extractionSource };
}

/** Audit the snapshot; ONE draft for every finding no open thread covers, else nothing_found. */
export async function auditAndDraft(): Promise<AuditOutcome> {
  const mode: FixtureMode = "issues"; // no renter request here: fixture mode uses the default "issues" fixture
  try {
    const snapshot = await getSnapshotFor(new Request("http://portal-job.internal/"));
    const findings = runAudit(snapshot).findings;
    const covered = new Set((await listThreads(mode)).filter(isOpenThread).flatMap((t) => t.findingIds));
    const remaining = findings.filter((f) => !covered.has(f.id));
    if (remaining.length === 0) return { outcome: "nothing_found" };
    const generated = await draftInquiry(remaining, snapshot);
    const draft = { ...generated, id: `${generated.id}-${randomBytes(4).toString("hex")}` };
    await saveDraft(draft, scopeOf(mode));
    return { outcome: "drafted", draftId: draft.id, findingIds: remaining.map((f) => f.id) };
  } catch (err) {
    if (err instanceof HttpError && err.code === "snapshot_incomplete") throw new PortalError("snapshot_incomplete");
    if (err instanceof Error && err.name === "NotImplemented") throw new PortalError("extraction_failed");
    throw err;
  }
}
