"use client";

import { Counteroffer } from "./counteroffer";
import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/components/use-api";
import { api } from "@/lib/api";
import { Report, ReportStatus, RentBars, CopySummary, price, useReportUrl } from "../upgrade/report";

export default function RenewalPage() {
  return (
    <Report title="Renewal comparison">
      <Renewal />
    </Report>
  );
}

function Renewal() {
  const renewal = useApi(api.renewal);
  const url = useReportUrl();
  const [changes, setChanges] = useState(false);
  if (renewal.status !== "ok") return <ReportStatus error={renewal.status === "error" ? renewal.error : undefined} />;
  const { currentMonthlyTotal, proposedMonthlyTotal, annualImpact, rows, changedClauses } = renewal.data;
  if (!rows.length) return <div className="panel">No renewal terms to compare.</div>;
  const base = rows.find((row) => row.term.trim().toLowerCase() === "base rent");
  const shown = rows.filter((row) => !changes || row.delta.cents !== 0);
  const summary = [
    "Lease renewal comparison",
    "Monthly total · " + price(currentMonthlyTotal) + " → " + price(proposedMonthlyTotal),
    "Annual change · " + price(annualImpact),
    ...changedClauses.map((c) => [c.section, c.summary].filter(Boolean).join(" · ")),
  ].join("\n");

  return (
    <>
      <div className="panel stack">
        <div className="rp-comparison">
          <div>
            <p className="muted">Annual change</p>
            <p className="rp-figure">
              {annualImpact.cents > 0 && "+"}
              {price(annualImpact)}
            </p>
            <p className="rp-caption">Base rent and recurring fees over 12 months.</p>
          </div>
          <RentBars
            rows={[
              { label: "Current monthly total", value: currentMonthlyTotal },
              { label: "Proposed monthly total", value: proposedMonthlyTotal, highlight: true },
            ]}
          />
        </div>
        <div className="cluster justify-between rp-note">
          <p className="muted">Monthly totals exclude usage-based utilities.</p>
          <Link href={url("/market")} className="cluster rp-link">
            Compare local rents
          </Link>
        </div>
      </div>
      {base && base.proposed.cents > 0 && <Counteroffer key={base.proposed.cents} report={renewal.data} base={base} />}
      <div className="panel stack">
        <div className="cluster justify-between">
          <h2>Monthly charges</h2>
          <label className="cluster text-sm cursor-pointer">
            <input
              type="checkbox"
              className="size-4 accent-(--pink)"
              checked={changes}
              onChange={(e) => setChanges(e.target.checked)}
            />{" "}
            Changes only
          </label>
        </div>
        <table className="rp-table">
          <thead>
            <tr>
              <th>Term</th>
              <th>Current</th>
              <th>Proposed</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.term}>
                <th scope="row">{row.term}</th>
                <td>{price(row.current)}</td>
                <td>{price(row.proposed)}</td>
                <td className={row.delta.cents ? "rp-accent" : "muted"}>
                  {row.delta.cents > 0 && "+"}
                  {price(row.delta)}
                </td>
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={4}>No changes to monthly charges.</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All terms</th>
              <td>{price(currentMonthlyTotal)}</td>
              <td>{price(proposedMonthlyTotal)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="panel stack">
        <div className="cluster justify-between">
          <h2>Changed clauses</h2>
          <CopySummary text={summary} />
        </div>
        {changedClauses.map(({ section, summary }) => (
          <p key={summary} className="cluster rp-note">
            {section && <span className="chip">{section}</span>}
            {summary}
          </p>
        ))}
        {!changedClauses.length && <p className="muted">No clause changes found.</p>}
      </div>
    </>
  );
}
