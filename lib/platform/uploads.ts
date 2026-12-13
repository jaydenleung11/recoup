// lib/platform/uploads.ts (Lane 2, node N7). Upload -> background extraction job (decision D4).
// Keys: upload/<id> = PDF bytes, upload-meta/<id> = {fileName, mimeType, kind}, extracted/<id> = ExtractionJob.
import { randomUUID } from "node:crypto";
import type { DocKind, ExtractedDocument } from "../contracts";
import { HttpError, dataSource, isFixtureMode } from "../errors";
import { extractDocument } from "../extract";
import { loadFixture } from "../fixtures";
import { getStore } from "../store";

export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

export type ExtractionJob = {
  id: string;
  status: "processing" | "done" | "failed";
  document?: ExtractedDocument;
  error?: string;
};

interface UploadMeta {
  fileName: string;
  mimeType: string;
  kind: DocKind;
  createdAt: string;
  /** DATA_SOURCE when the upload was made; fixture-made jobs never feed an upload-mode snapshot. Absent on older records. */
  source?: string;
}

/** Ids are server-generated UUIDs; anything else never reaches a store key. */
const ID_RE = /^[0-9a-f-]{36}$/;
const DEFAULT_TIMEOUT_MS = 5 * 60_000;
const timeoutMs = () => {
  const n = Number(process.env.EXTRACTION_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
};

const bytesKey = (id: string) => `upload/${id}`;
const metaKey = (id: string) => `upload-meta/${id}`;
const jobKey = (id: string) => `extracted/${id}`;

const isPdfBytes = (b: Uint8Array) =>
  b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d; // "%PDF-"

/** Validate (PDF only, 5 MB max), then store upload/<id> and its job record; returns the processing job. */
export async function createUpload(input: {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  kind: DocKind;
}): Promise<ExtractionJob> {
  if (input.bytes.length > UPLOAD_MAX_BYTES) {
    throw new HttpError(413, "payload_too_large", "File is larger than 5 MB");
  }
  if (input.mimeType !== "application/pdf" || !isPdfBytes(input.bytes)) {
    throw new HttpError(400, "unsupported_file_type", "Only PDF files are supported");
  }
  const id = randomUUID();
  const store = getStore();
  const meta: UploadMeta = {
    fileName: input.fileName,
    mimeType: input.mimeType,
    kind: input.kind,
    createdAt: new Date().toISOString(),
    source: dataSource(),
  };
  const job: ExtractionJob = { id, status: "processing" };
  await store.setBytes(bytesKey(id), input.bytes);
  await store.set(metaKey(id), meta);
  await store.set(jobKey(id), job);
  return job;
}

/** Run extraction for a stored upload and record extracted/<id>. Never throws; failures are recorded. */
export async function runExtraction(id: string): Promise<ExtractionJob> {
  if (!ID_RE.test(id)) return { id, status: "failed", error: "Invalid document id" };
  const store = getStore();
  const record = async (job: ExtractionJob) => {
    await store.set(jobKey(id), job);
    return job;
  };
  try {
    const existing = await store.get<ExtractionJob>(jobKey(id));
    if (existing && existing.status !== "processing") return existing; // idempotent
    const meta = await store.get<UploadMeta>(metaKey(id));
    if (!meta) return await record({ id, status: "failed", error: "Upload not found" });
    if (isFixtureMode()) {
      const document: ExtractedDocument = { ...loadFixture(`extract.${meta.kind}`), fileName: meta.fileName };
      return await record({ id, status: "done", document });
    }
    const bytes = await store.getBytes(bytesKey(id));
    if (!bytes) return await record({ id, status: "failed", error: "Upload bytes not found" });
    const document = await extractDocument({
      fileName: meta.fileName,
      mimeType: meta.mimeType,
      kind: meta.kind,
      bytes,
    });
    return await record({ id, status: "done", document });
  } catch (err) {
    // Log the error class only: messages from the model or schema validation can quote document text.
    // A fixed error code (e.g. extraction_unavailable) is safe to log; anything not shaped like one is dropped.
    const code = (err as { code?: unknown } | null)?.code;
    const safeCode = typeof code === "string" && /^[a-z_]{1,64}$/.test(code) ? ` ${code}` : "";
    console.error(`[runExtraction] failed ${id} ${err instanceof Error ? err.name : "UnknownError"}${safeCode}`);
    try {
      return await record({ id, status: "failed", error: "Extraction failed" });
    } catch {
      return { id, status: "failed", error: "Extraction failed" };
    }
  }
}

/** A job still "processing" past EXTRACTION_TIMEOUT_MS (default 5 min) reads back as failed (extraction_timeout). */
export async function getExtraction(id: string): Promise<ExtractionJob | undefined> {
  if (!ID_RE.test(id)) return undefined;
  const store = getStore();
  const job = await store.get<ExtractionJob>(jobKey(id));
  if (!job || job.status !== "processing") return job;
  const meta = await store.get<UploadMeta>(metaKey(id));
  if (meta && Date.now() - Date.parse(meta.createdAt) > timeoutMs()) {
    return { id, status: "failed", error: "extraction_timeout: extraction did not finish in time" };
  }
  return job;
}

/** Ask the Netlify background function to run the job. It answers 202 at once, so awaiting this is cheap. Best effort. */
/** `origin` is the request's own origin: on a deploy preview process.env.URL is PRODUCTION's url, not this deploy's. */
export async function triggerBackgroundExtraction(id: string, origin?: string): Promise<void> {
  if (!process.env.URL) return; // set by Netlify; absent locally and in tests
  const base = origin ?? process.env.URL;
  try {
    await fetch(`${base}/api/background/extract`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // The job stays "processing"; the client can re-upload. Nothing to leak here.
  }
}

/** Every successfully extracted document, except ones made in fixture mode (demo data). Jobs with no recorded source stay usable. */
export async function listDoneDocuments(): Promise<ExtractedDocument[]> {
  const store = getStore();
  const keys = await store.list("extracted/");
  const docs = await Promise.all(
    keys.map(async (k) => {
      const job = await store.get<ExtractionJob>(k);
      if (job?.status !== "done" || !job.document) return [];
      const meta = await store.get<UploadMeta>(metaKey(k.slice("extracted/".length)));
      return meta?.source === "fixture" ? [] : [job.document];
    }),
  );
  return docs.flat();
}
