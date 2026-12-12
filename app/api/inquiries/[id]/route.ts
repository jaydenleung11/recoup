import { fixtureMode, loadFixture } from "@/lib/fixtures";
import { apiError, handle, ok } from "@/lib/http";
import { getThread } from "@/lib/platform/inquiries";
import { InquiryThreadSchema } from "@/lib/schemas";

export const GET = handle(async (req: Request, ctx: RouteContext<"/api/inquiries/[id]">) => {
  const { id } = await ctx.params;
  const thread =
    (await getThread(id)) ??
    (fixtureMode(req) === "issues" ? loadFixture("demo.inquiries").find((t) => t.id === id) : undefined);
  if (!thread) return apiError(404, "inquiry_not_found", `No inquiry ${id}`);
  return ok(InquiryThreadSchema, thread);
});
