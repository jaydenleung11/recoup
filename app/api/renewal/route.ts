import { connection } from "next/server";
import { compareRenewal } from "@/lib/detect";
import { loadFixture } from "@/lib/fixtures";
import { handle, ok } from "@/lib/http";
import { requirePremium } from "@/lib/platform/entitlement";
import { RenewalComparisonSchema } from "@/lib/schemas";

// Premium-gated (402 premium_required when not entitled; bypassed in fixture demo mode).
// TODO(lane2): read current + proposed lease from the Store.
export const GET = handle(async (req: Request) => {
  await connection(); // per-request: the gate must not be prerendered at build time
  const gate = await requirePremium(req);
  if (gate) return gate;
  const { current, proposed } = loadFixture("renewal.demo");
  return ok(RenewalComparisonSchema, compareRenewal(current, proposed));
});
