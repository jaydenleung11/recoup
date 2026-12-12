"use client";
// Stub (Lane 1 owns): lease renewal comparison.
import { JsonView } from "@/components/json-view";
import { useApi } from "@/components/use-api";
import { api } from "@/lib/api";

export default function RenewalPage() {
  const renewal = useApi(api.renewal);
  return (
    <>
      <h1 className="text-2xl font-semibold">Renewal comparison</h1>
      <JsonView title="Current vs proposed" description="GET /api/renewal" state={renewal} />
    </>
  );
}
