"use client";
// Stub (Lane 1 owns): finding detail + explanation.
import { useParams } from "next/navigation";
import { JsonView } from "@/components/json-view";
import { useApi } from "@/components/use-api";
import { api } from "@/lib/api";

export default function FindingPage() {
  const { id } = useParams<{ id: string }>();
  const explanation = useApi((f) => api.explainFinding(id, f), [id]);
  const audit = useApi(
    async (f) => {
      const found = (await api.audit(f)).findings.find((x) => x.id === id);
      if (!found) throw new Error(`No finding ${id}`);
      return found;
    },
    [id],
  );
  return (
    <>
      <h1 className="text-2xl font-semibold">Finding</h1>
      <p className="text-sm text-muted-foreground">Review any amendments before contacting management.</p>
      <JsonView title="Explanation" description={`GET /api/findings/${id}/explain`} state={explanation} />
      <JsonView title="Evidence" description="From GET /api/audit" state={audit} />
    </>
  );
}
