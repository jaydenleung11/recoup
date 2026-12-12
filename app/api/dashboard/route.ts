import { fixtureMode, fixturePrefix, loadFixture } from "@/lib/fixtures";
import { handle, ok } from "@/lib/http";
import { DashboardSummarySchema } from "@/lib/schemas";

// TODO(lane2): derive from runAudit(snapshot) + stored inquiries instead of the fixture.
export const GET = handle(async (req: Request) => {
  return ok(DashboardSummarySchema, loadFixture(`${fixturePrefix(fixtureMode(req))}.dashboard`));
});
