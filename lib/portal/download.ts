// lib/portal/download.ts (Lane 2, portal-fetch). Find the downloaded file in String's files API and validate it.
// The PDF is untrusted data: type, magic, size and checksum are checked before it reaches the upload pipeline.
import { createHash } from "node:crypto";
import { UPLOAD_MAX_BYTES } from "../platform/uploads";
import { PortalError } from "./errors";
import { StringError, type StringFile } from "./string-client";

const isPdfMagic = (b: Uint8Array) =>
  b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d; // "%PDF-"

export function validatePortalPdf(i: {
  bytes: Uint8Array;
  contentType: string;
  fileName: string;
  expectedSha256?: string;
}): { sha256: string } {
  if (i.bytes.length === 0 || i.bytes.length > UPLOAD_MAX_BYTES) throw new PortalError("payload_too_large");
  const type = (i.contentType ?? "").split(";")[0].trim().toLowerCase();
  const typeOk = type === "application/pdf" || (type === "application/octet-stream" && /\.pdf$/i.test(i.fileName));
  if (!typeOk || !isPdfMagic(i.bytes)) throw new PortalError("unsupported_file_type");
  const sha256 = createHash("sha256").update(i.bytes).digest("hex");
  if (i.expectedSha256 !== undefined && i.expectedSha256.toLowerCase() !== sha256) throw new PortalError("checksum_mismatch");
  return { sha256 };
}

/** Poll the listing for a completed file with this name and a guid that wasn't there before the click. */
export async function waitForDownloadedFile(
  client: { listFiles(sessionId: string): Promise<StringFile[]> },
  sessionId: string,
  o: { suggestedFilename: string; knownGuids: Set<string>; sleep: (ms: number) => Promise<void>; deadline: number },
): Promise<StringFile> {
  for (;;) {
    let wait = 1000;
    try {
      const files = await client.listFiles(sessionId);
      const mine = files.filter(
        (f) => f.suggestedFilename === o.suggestedFilename && !(f.guid && o.knownGuids.has(f.guid)),
      );
      const done = mine.find((f) => f.state === "completed" && f.path);
      if (done) return done;
      if (mine.some((f) => f.state === "failed" || f.state === "canceled")) throw new PortalError("download_failed");
    } catch (err) {
      if (!(err instanceof StringError && err.code === "file_in_progress")) throw err;
      wait = err.retryAfterMs ?? wait;
    }
    if (Date.now() + wait > o.deadline) throw new PortalError("timeout");
    await o.sleep(wait);
  }
}
