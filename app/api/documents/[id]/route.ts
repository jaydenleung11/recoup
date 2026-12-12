import { apiError, handle, ok } from "@/lib/http";
import { getExtraction } from "@/lib/platform/uploads";
import { ExtractionJobSchema } from "@/lib/schemas";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/documents/[id]">) => {
  const { id } = await ctx.params;
  const job = await getExtraction(id);
  if (!job) return apiError(404, "document_not_found", `No document ${id}`);
  return ok(ExtractionJobSchema, job);
});
