import { fixtureMode, loadFixture } from "@/lib/fixtures";
import { handle, ok } from "@/lib/http";
import { InquiryThreadListSchema } from "@/lib/schemas";

// TODO(lane2): read threads from the Store.
export const GET = handle(async (req: Request) => {
  return ok(InquiryThreadListSchema, fixtureMode(req) === "clean" ? [] : loadFixture("demo.inquiries"));
});
