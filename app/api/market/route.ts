import { getSnapshotFor, handle, ok } from "@/lib/http";
import { getMarketReport } from "@/lib/market";
import { requirePremium } from "@/lib/platform/entitlement";
import { MarketReportSchema } from "@/lib/schemas";

// Premium-gated (402 premium_required when not entitled; bypassed in fixture demo mode). Reads req.url, so runs per request.
export const GET = handle(async (req: Request) => {
  const gate = await requirePremium(req);
  if (gate) return gate;
  return ok(MarketReportSchema, await getMarketReport(await getSnapshotFor(req)));
});
