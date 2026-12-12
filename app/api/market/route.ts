import { getSnapshotFor, handle, ok } from "@/lib/http";
import { getMarketReport } from "@/lib/market";
import { MarketReportSchema } from "@/lib/schemas";

// TODO(lane2): Premium-gate (402 ApiError when not entitled; bypass in fixture demo mode).
export const GET = handle(async (req: Request) => {
  return ok(MarketReportSchema, await getMarketReport(await getSnapshotFor(req)));
});
