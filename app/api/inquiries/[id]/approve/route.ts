import { loadFixture } from "@/lib/fixtures";
import { handle, ok, readJson } from "@/lib/http";
import { ApproveInquiryRequestSchema, InquiryThreadSchema } from "@/lib/schemas";

// STUB. TODO(lane2): store an approval bound to sha256(to+subject+body); sending must refuse without a
// matching approval hash; idempotent; force `to` = DEMO_RECIPIENT unless ALLOW_REAL_RECIPIENTS=true.
// This stub sends nothing.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/inquiries/[id]/approve">) => {
  const { id } = await ctx.params;
  const body = await readJson(req, ApproveInquiryRequestSchema);
  const draft = loadFixture("demo.draft");
  return ok(InquiryThreadSchema, {
    id,
    findingIds: draft.findingIds,
    status: "approved",
    to: body.to,
    subject: body.subject,
    events: [
      { at: new Date().toISOString(), type: "drafted", summary: "Inquiry drafted." },
      { at: new Date().toISOString(), type: "approved", summary: "Renter approved the inquiry (stub; nothing sent)." },
    ],
  });
});
