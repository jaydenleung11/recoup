"use client";
// Renewal check (Lane 1, Premium): the current lease against a proposed renewal, term by term.
import { InfoIcon } from "lucide-react";
import { PageHeader, SectionLabel } from "@/components/app/page-header";
import { ApiBoundary } from "@/components/app/states";
import { Stat } from "@/components/app/stat";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useApi } from "@/components/use-api";
import { api } from "@/lib/api";
import { fmt, fmtSigned } from "@/lib/ui";

export default function RenewalPage() {
  const renewal = useApi(api.renewal);
  return (
    <>
      <PageHeader
        eyebrow="Renewal · Premium"
        title="What a renewal would change"
        description="Your current lease next to the proposed one, so every change is visible before you sign."
      />
      <ApiBoundary state={renewal} premiumFeature="The renewal check">
        {(r) => (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Current monthly total" value={fmt(r.currentMonthlyTotal)} />
              <Stat label="Proposed monthly total" value={fmt(r.proposedMonthlyTotal)} />
              <Stat
                label="Impact over a year"
                value={fmtSigned(r.annualImpact)}
                hint={
                  r.annualImpact.cents > 0
                    ? "More than you pay now"
                    : r.annualImpact.cents < 0
                      ? "Less than you pay now"
                      : "No change"
                }
              />
            </div>

            <section className="mt-12" aria-label="Term by term">
              <SectionLabel>Term by term</SectionLabel>
              <div className="mt-4 border border-foreground/10">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Term</TableHead>
                      <TableHead className="text-right">Current</TableHead>
                      <TableHead className="text-right">Proposed</TableHead>
                      <TableHead className="text-right">Change</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {r.rows.map((row) => (
                      <TableRow key={row.term}>
                        <TableCell className="font-medium">{row.term}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmt(row.current)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmt(row.proposed)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.delta.cents === 0 ? (
                            <span className="text-muted-foreground">No change</span>
                          ) : (
                            <span className="font-medium">{fmtSigned(row.delta)}</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </section>

            {r.changedClauses.length > 0 ? (
              <section className="mt-12" aria-label="Changed clauses">
                <SectionLabel>Clauses that changed</SectionLabel>
                <ul className="mt-4 space-y-3">
                  {r.changedClauses.map((c, i) => (
                    <li key={`${c.section ?? "clause"}-${i}`} className="border border-foreground/10 p-5">
                      {c.section ? (
                        <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground">
                          {c.section}
                        </p>
                      ) : null}
                      <p className={c.section ? "mt-2 text-sm leading-relaxed" : "text-sm leading-relaxed"}>
                        {c.summary}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <div
              role="note"
              className="mt-10 flex items-start gap-3 border-l-2 border-[#fbb315] bg-foreground/[0.025] p-4 text-sm"
            >
              <InfoIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <p>
                A higher renewal offer isn&apos;t a billing error. Use this to decide what to ask about or negotiate.
              </p>
            </div>
          </>
        )}
      </ApiBoundary>
    </>
  );
}
