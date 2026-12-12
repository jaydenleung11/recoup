import { fixtureMode } from "@/lib/fixtures";
import { apiError, handle, ok } from "@/lib/http";
import { getDraft, scopeOf } from "@/lib/platform/inquiries";
import { InquiryDraftSchema } from "@/lib/schemas";

// Draft ids are generated server-side: <fixtureId>-<hex>, uuids, and <threadId>-f1 follow-ups.
const DRAFT_ID_RE = /^[A-Za-z0-9-]{1,100}$/;

export const GET = handle(async (req: Request, ctx: RouteContext<"/api/inquiries/draft/[id]">) => {
  const { id } = await ctx.params;
  // Reject malformed ids before any store access.
  if (!DRAFT_ID_RE.test(id)) return apiError(404, "draft_not_found", "No such draft");
  const draft = await getDraft(id, scopeOf(fixtureMode(req)));
  if (!draft) return apiError(404, "draft_not_found", `No draft ${id}`);
  return ok(InquiryDraftSchema, draft);
});
