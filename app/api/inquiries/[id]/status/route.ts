import { fixtureMode } from "@/lib/fixtures";
import { handle, ok, readJson } from "@/lib/http";
import { scopeOf, updateStatus } from "@/lib/platform/inquiries";
import { InquiryThreadSchema, StatusUpdateRequestSchema } from "@/lib/schemas";

export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/inquiries/[id]/status">) => {
  const { id } = await ctx.params;
  const update = await readJson(req, StatusUpdateRequestSchema);
  return ok(InquiryThreadSchema, await updateStatus(id, update, scopeOf(fixtureMode(req))));
});
