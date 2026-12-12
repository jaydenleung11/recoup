import { extractDocument } from "@/lib/extract";
import { apiError, handle, ok, readForm } from "@/lib/http";
import { DocKindSchema, ExtractedDocumentSchema } from "@/lib/schemas";

// multipart/form-data: file (PDF), kind (lease|invoice|renewal).
// TODO(lane2): hand large files to netlify/functions/extract-background.ts and store the result.
export const POST = handle(async (req: Request) => {
  const form = await readForm(req);
  const kind = DocKindSchema.parse(form.get("kind") ?? "invoice");
  const file = form.get("file");
  if (file !== null && !(file instanceof File)) return apiError(400, "invalid_file", "file must be a file upload");
  const bytes = file ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array();
  const doc = await extractDocument({
    fileName: file?.name ?? "",
    mimeType: file?.type || "application/pdf",
    bytes,
    kind,
  });
  return ok(ExtractedDocumentSchema, doc);
});
