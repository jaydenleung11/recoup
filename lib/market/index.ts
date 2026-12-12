// lib/market. Lane 1 owns. Market comps via String (stealth browser); labeled fixture fallback on 403.
// Market data is kept separate from billing findings: above-market rent is not a billing error.
import type { GetMarketReport } from "../seams";
import { loadFixture } from "../fixtures";

export const getMarketReport: GetMarketReport = async (_snapshot, _proposedRenewalRent) => {
  // TODO(lane1): call String; on failure return the fixture with source: "fixture".
  return loadFixture("demo.market");
};
