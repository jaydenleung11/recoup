import { compareRenewal } from "@/lib/detect";
import { loadFixture } from "@/lib/fixtures";
import { handle, ok } from "@/lib/http";
import { RenewalComparisonSchema } from "@/lib/schemas";

// TODO(lane2): Premium-gate; read current + proposed lease from the Store.
export const GET = handle(async () => {
  const { current, proposed } = loadFixture("renewal.demo");
  return ok(RenewalComparisonSchema, compareRenewal(current, proposed));
});
