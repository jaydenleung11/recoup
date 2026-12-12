import { fixtureMode } from "@/lib/fixtures";
import { apiError, handle, ok } from "@/lib/http";
import { findThread, scopeOf } from "@/lib/platform/inquiries";
import { InquiryThreadSchema } from "@/lib/schemas";

export const GET = handle(async (req: Request, ctx: RouteContext<"/api/inquiries/[id]">) => {
  const { id } = await ctx.params;
  const thread = await findThread(id, scopeOf(fixtureMode(req)));
  if (!thread) return apiError(404, "inquiry_not_found", `No inquiry ${id}`);
  return ok(InquiryThreadSchema, thread);
});
