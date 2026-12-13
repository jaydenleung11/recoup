import { apiError, handle, ok, readForm } from "@/lib/http";
import { createUpload, runExtraction, triggerBackgroundExtraction, UPLOAD_MAX_BYTES } from "@/lib/platform/uploads";
import { DocKindSchema, ExtractionJobSchema } from "@/lib/schemas";
import { isFixtureMode } from "@/lib/errors";

// multipart/form-data: file (PDF, 5 MB max), kind (lease|invoice|renewal). Returns 202 {id, status}; poll GET /api/documents/:id.
export const POST = handle(async (req: Request) => {
  const form = await readForm(req);
  const kind = DocKindSchema.parse(form.get("kind") ?? "invoice");
  const file = form.get("file");
  if (!(file instanceof File)) return apiError(400, "invalid_file", "file must be a file upload");
  if (file.size > UPLOAD_MAX_BYTES) return apiError(413, "payload_too_large", "File is larger than 5 MB");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const job = await createUpload({ fileName: file.name, mimeType: file.type, bytes, kind });
  if (isFixtureMode()) {
    // Fixture extraction is instant and offline, so finish it inline.
    return ok(ExtractionJobSchema, await runExtraction(job.id).then((j) => ({ id: j.id, status: j.status })), { status: 202 });
  }
  await triggerBackgroundExtraction(job.id, new URL(req.url).origin);
  return ok(ExtractionJobSchema, { id: job.id, status: "processing" }, { status: 202 });
});
