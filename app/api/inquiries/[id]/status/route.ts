import { loadFixture } from "@/lib/fixtures";
import { apiError, handle, ok, readJson } from "@/lib/http";
import { InquiryThreadSchema, StatusUpdateRequestSchema } from "@/lib/schemas";

// STUB. TODO(lane2): persist the status change in the Store.
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/inquiries/[id]/status">) => {
  const { id } = await ctx.params;
  const update = await readJson(req, StatusUpdateRequestSchema);
  const thread = loadFixture("demo.inquiries").find((t) => t.id === id);
  if (!thread) return apiError(404, "inquiry_not_found", `No inquiry ${id}`);
  return ok(InquiryThreadSchema, {
    ...thread,
    status: update.status,
    recovered: update.recovered ?? thread.recovered,
    events: [
      ...thread.events,
      {
        at: new Date().toISOString(),
        type: "status_change",
        summary: update.note ?? `Status changed to ${update.status}.`,
      },
    ],
  });
});
