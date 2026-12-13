import { BookOpenIcon, ChevronDownIcon, FileTextIcon } from "lucide-react";
import type { EvidenceItem, Finding, Money } from "@/lib/contracts";
import { fmt, fmtSigned, formatPeriod, PROVENANCE_LABEL } from "@/lib/ui";
import { cn } from "@/lib/utils";

const sourceHeading =
  "flex min-h-5 items-center gap-2 font-mono text-xs tracking-[0.14em] text-foreground/75 uppercase";

/** Keep the billed amount and its basis in view while the renter checks the source record. */
function EvidenceRow({ item, rent }: { item: EvidenceItem; rent: boolean }) {
  const ref = item.leaseRef;
  const amount = item.actual ?? item.expected;
  const citation = [ref?.section, ref?.page !== undefined && `p. ${ref.page}`].filter(Boolean).join(" · ");
  const record = (ref ? [PROVENANCE_LABEL[ref.provenance], ref.doc] : [item.invoiceId, item.lineId, item.paymentId])
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex flex-col gap-3">
      <details className="group peer">
        <summary
          className={cn(
            "flex min-h-14 cursor-pointer list-none items-center gap-3 border px-3 py-2 select-text focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#eca8d6] motion-safe:transition-colors motion-safe:duration-200 sm:min-h-16 sm:px-4 [&::-webkit-details-marker]:hidden",
            item.invoiceId
              ? "border-[#eca8d6]/40 bg-[#eca8d6]/[0.08] text-[#eca8d6] hover:border-[#eca8d6]/80 group-open:border-[#eca8d6]/70"
              : "border-foreground/15 bg-foreground/[0.025] hover:border-foreground/50 group-open:border-foreground/40",
          )}
        >
          <span className="mr-auto text-sm font-medium sm:text-base">
            {rent ? <span className="sr-only">{item.invoiceId ? "Invoice " : "Lease "}</span> : null}
            {rent ? "Base rent" : item.label}
          </span>
          {amount ? (
            <span className="text-2xl font-medium tracking-tight tabular-nums sm:text-3xl">{fmt(amount)}</span>
          ) : null}
          <ChevronDownIcon
            aria-hidden="true"
            className="size-4 shrink-0 opacity-80 group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-200"
          />
        </summary>
        <div className="space-y-2 border-b border-foreground/15 px-3 py-3 text-sm leading-relaxed motion-safe:group-open:animate-in motion-safe:group-open:fade-in motion-safe:group-open:slide-in-from-top-1 motion-safe:duration-200">
          <p>{item.note}</p>
          {item.actual && item.expected ? (
            <p className="text-foreground/70 tabular-nums">Expected {fmt(item.expected)}</p>
          ) : null}
          {record ? <p className="font-mono text-xs text-foreground/65">{record}</p> : null}
        </div>
      </details>
      {item.invoiceId && item.expected ? (
        <p className={cn("text-sm leading-relaxed text-foreground/70 peer-open:hidden", rent && "hidden sm:block")}>
          {item.note}
        </p>
      ) : null}
      {citation ? <p className="font-mono text-xs text-foreground/70">{citation}</p> : null}
      {ref?.excerpt ? (
        <blockquote className="text-base leading-relaxed text-balance">“{ref.excerpt}”</blockquote>
      ) : null}
    </div>
  );
}

/** The same comparison follows a charge through the sample, signed-in finding and draft preview. */
export function EvidenceCard({ finding, monthTotal }: { finding: Finding; monthTotal?: Money }) {
  const billed = finding.evidence.filter((item) => item.invoiceId);
  const basis = finding.evidence.filter((item) => !item.invoiceId);
  const period = formatPeriod(finding.period);
  const hasLease = basis.some((item) => item.leaseRef || item.label.startsWith("Lease"));
  const basisTitle = hasLease
    ? basis.some((item) => item.paymentId)
      ? "Lease and payment"
      : "Lease"
    : finding.kind === "utility_anomaly"
      ? "Billing history"
      : "Comparison";

  return (
    <section aria-label="Evidence" className="border border-foreground/20 bg-card wrap-anywhere">
      <h2 className="sr-only">Compare the sources</h2>
      <div className="grid divide-y divide-foreground/15 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <div data-source="invoice" className="space-y-3 p-4 sm:space-y-4 sm:p-6">
          <h3 className={sourceHeading}>
            <FileTextIcon aria-hidden="true" className="size-4 shrink-0" />
            Invoice
            <span className="ml-auto font-sans text-sm tracking-normal normal-case">{period}</span>
          </h3>
          {billed.map((item, i) => (
            <EvidenceRow key={i} item={item} rent={finding.kind === "rent_mismatch"} />
          ))}
          {billed.length === 0 ? <p>Invoice details are unavailable.</p> : null}
        </div>
        <div data-source="basis" className="space-y-3 p-4 sm:space-y-4 sm:p-6">
          <h3 className={sourceHeading}>
            <BookOpenIcon aria-hidden="true" className="size-4 shrink-0" />
            {basisTitle}
          </h3>
          {basis.map((item, i) => (
            <EvidenceRow key={i} item={item} rent={finding.kind === "rent_mismatch"} />
          ))}
          {basis.length === 0 ? (
            <p className="text-sm leading-relaxed text-foreground/70">
              {finding.kind === "unexplained_fee"
                ? "No matching fee appears in the lease. An amendment could explain the charge."
                : "No lease reference is available for this charge."}
            </p>
          ) : null}
        </div>
      </div>
      <div
        data-source="difference"
        className="flex items-center justify-between gap-2 border-t border-foreground/15 px-4 py-4 sm:px-6 sm:py-5"
      >
        <div>
          <p className="font-medium">Potential discrepancy</p>
          {monthTotal && monthTotal.cents > finding.recoverable.cents ? (
            <p className="mt-1 text-sm text-foreground/70">Part of {fmt(monthTotal)} flagged this month</p>
          ) : null}
        </div>
        <span className="shrink-0 text-3xl font-medium tracking-tight text-[#eca8d6] tabular-nums sm:text-4xl">
          {fmtSigned(finding.recoverable)}
        </span>
      </div>
    </section>
  );
}
