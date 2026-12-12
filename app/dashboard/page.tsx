"use client";
// Stub (Lane 1 owns): dashboard summary + audit findings, rendered raw.
import Link from "next/link";
import { JsonView } from "@/components/json-view";
import { useApi, useFixture } from "@/components/use-api";
import { api, formatMoney } from "@/lib/api";

export default function DashboardPage() {
  const fixture = useFixture();
  const q = fixture ? `?fixture=${fixture}` : "";
  const summary = useApi(api.dashboard);
  const audit = useApi(api.audit);
  return (
    <>
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <JsonView title="Audit" description="GET /api/audit" state={audit}>
        {(a) =>
          a.status === "clean" ? (
            <p className="font-medium">Clean bill of health: all {a.checked.length} checks passed.</p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {a.findings.map((f) => (
                <li key={f.id}>
                  <Link className="underline" href={`/findings/${f.id}${q}`}>
                    {f.title}
                  </Link>{" "}
                  ({formatMoney(f.recoverable)}, {f.confidence})
                </li>
              ))}
            </ul>
          )
        }
      </JsonView>
      <JsonView title="Summary" description="GET /api/dashboard" state={summary} />
    </>
  );
}
