import { loadFixture } from "@/lib/fixtures";
import { apiError, handle, ok } from "@/lib/http";
import { InquiryThreadSchema } from "@/lib/schemas";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/inquiries/[id]">) => {
  const { id } = await ctx.params;
  const thread = loadFixture("demo.inquiries").find((t) => t.id === id);
  if (!thread) return apiError(404, "inquiry_not_found", `No inquiry ${id}`);
  return ok(InquiryThreadSchema, thread);
});
