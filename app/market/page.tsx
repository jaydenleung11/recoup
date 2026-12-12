"use client";
// Market comparison (Lane 1, Premium): how the rent compares with nearby listings. Kept separate from billing findings.
import { InfoIcon } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { ApiBoundary } from "@/components/app/states";
import { Stat } from "@/components/app/stat";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useApi } from "@/components/use-api";
import { api } from "@/lib/api";
import { fmt, fmtSigned, formatDate, money } from "@/lib/ui";

export default function MarketPage() {
  const report = useApi(api.market);
  return (
    <>
      <PageHeader
        eyebrow="Market · Premium"
        title="How your rent compares"
        description="Similar listings nearby, so you can see where your rent and any renewal offer sit."
      />
      <ApiBoundary state={report} premiumFeature="Market comparison">
        {(r) => {
          const proposed = r.proposedRenewalRent;
          return (
            <>
              <div
                role="note"
                className="mb-8 flex items-start gap-3 border-l-2 border-[#fbb315] bg-foreground/[0.025] p-4 text-sm"
              >
                <InfoIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <p>
                  <span className="font-medium">{r.caveat}</span> This is context for a conversation about rent, not a
                  billing finding.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Your rent" value={fmt(r.currentRent)} hint="Per month" />
                <Stat
                  label="Median asking nearby"
                  value={fmt(r.medianAsking)}
                  hint={`${r.comps.length} comparable listings`}
                />
                {proposed ? (
                  <Stat label="Proposed renewal" value={fmt(proposed)} hint="From your renewal offer" />
                ) : null}
                {r.premiumVsMedianPct !== undefined ? (
                  <Stat
                    label={`${proposed ? "Renewal" : "Rent"} vs. median`}
                    value={`${r.premiumVsMedianPct > 0 ? "+" : r.premiumVsMedianPct < 0 ? "−" : ""}${Math.abs(r.premiumVsMedianPct).toFixed(1)}%`}
                    hint={r.annualizedDifference ? `${fmtSigned(r.annualizedDifference)} per year` : undefined}
                  />
                ) : null}
              </div>

              <section className="mt-12" aria-label="Comparable listings">
                <h2 className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
                  Comparable listings
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {r.query.neighborhood} · {r.query.beds} bed{r.query.beds === 1 ? "" : "s"}
                  {r.query.sqft ? ` · about ${r.query.sqft} sq ft` : ""}
                </p>
                <div className="mt-4 border border-foreground/10">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Listing</TableHead>
                        <TableHead>Size</TableHead>
                        <TableHead className="text-right">Asking rent</TableHead>
                        <TableHead className="text-right">vs. your rent</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {r.comps.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="whitespace-normal">
                            {c.url && /^https?:\/\//.test(c.url) ? (
                              <a
                                href={c.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium underline underline-offset-4"
                              >
                                {c.title}
                              </a>
                            ) : (
                              <span className="font-medium">{c.title}</span>
                            )}
                            <span className="block text-xs text-muted-foreground">
                              {c.neighborhood}
                              {c.listedAt ? ` · listed ${formatDate(c.listedAt)}` : ""}
                            </span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {c.beds} bd{c.baths ? ` · ${c.baths} ba` : ""}
                            {c.sqft ? ` · ${c.sqft} sq ft` : ""}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{fmt(c.askingRent)}</TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">
                            {fmtSigned(money(c.askingRent.cents - r.currentRent.cents))}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  {r.source === "string" ? "Live listings via String." : "Demo data, not live listings."} Updated{" "}
                  {formatDate(r.fetchedAt)}.
                </p>
              </section>
            </>
          );
        }}
      </ApiBoundary>
    </>
  );
}
