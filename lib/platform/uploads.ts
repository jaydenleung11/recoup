// lib/platform/uploads.ts (Lane 2, node N7, wave 2). Upload -> background extraction job (decision D4).
import type { DocKind, ExtractedDocument } from "../contracts";
import { NotImplemented } from "../errors";

export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

export type ExtractionJob = {
  id: string;
  status: "processing" | "done" | "failed";
  document?: ExtractedDocument;
  error?: string;
};

/** Store upload/<id> (PDF only, 5 MB max) and its job record; returns the processing job. */
export async function createUpload(_input: {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  kind: DocKind;
}): Promise<ExtractionJob> {
  throw new NotImplemented(2, "createUpload (node N7)");
}

/** Run extraction for a stored upload and record extracted/<id> (called by the background function). */
export async function runExtraction(_id: string): Promise<ExtractionJob> {
  throw new NotImplemented(2, "runExtraction (node N7)");
}

export async function getExtraction(_id: string): Promise<ExtractionJob | undefined> {
  throw new NotImplemented(2, "getExtraction (node N7)");
}
