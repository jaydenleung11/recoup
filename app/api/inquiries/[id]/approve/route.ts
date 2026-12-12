import { fixtureMode } from "@/lib/fixtures";
import { handle, ok, readJson } from "@/lib/http";
import { approveAndSend, scopeOf } from "@/lib/platform/inquiries";
import { ApproveInquiryRequestSchema, InquiryThreadSchema } from "@/lib/schemas";

// Renter approval bound to sha256(to, subject, body); approveAndSend sends only a matching approval, once.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/inquiries/[id]/approve">) => {
  const { id } = await ctx.params;
  const body = await readJson(req, ApproveInquiryRequestSchema);
  return ok(InquiryThreadSchema, await approveAndSend(id, body, scopeOf(fixtureMode(req))));
});
