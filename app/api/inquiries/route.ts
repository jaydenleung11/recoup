import { fixtureMode } from "@/lib/fixtures";
import { handle, ok } from "@/lib/http";
import { listThreads } from "@/lib/platform/inquiries";
import { InquiryThreadListSchema } from "@/lib/schemas";

export const GET = handle(async (req: Request) => {
  return ok(InquiryThreadListSchema, await listThreads(fixtureMode(req)));
});
