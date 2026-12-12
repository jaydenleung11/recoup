"use client";
// Stub (Lane 1 owns): market report, kept separate from billing findings.
import { JsonView } from "@/components/json-view";
import { useApi } from "@/components/use-api";
import { api } from "@/lib/api";

export default function MarketPage() {
  const report = useApi(api.market);
  return (
    <>
      <h1 className="text-2xl font-semibold">Market report</h1>
      <JsonView title="Comparable listings" description="GET /api/market" state={report}>
        {(r) => (
          <p className="text-sm">
            Source: {r.source}. {r.caveat}
          </p>
        )}
      </JsonView>
    </>
  );
}
