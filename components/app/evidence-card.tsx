import type { EvidenceItem } from "@/lib/contracts";
import { fmt, fmtSigned, money, PROVENANCE_LABEL } from "@/lib/ui";

/** One piece of evidence: what was expected, what was charged, and exactly where it came from. */
export function EvidenceCard({ item, index }: { item: EvidenceItem; index: number }) {
  const ref = item.leaseRef;
  const refLine = ref
    ? [ref.doc, ref.section, ref.page !== undefined ? `page ${ref.page}` : undefined].filter(Boolean).join(" · ")
    : undefined;
  const diff = item.expected && item.actual ? money(item.actual.cents - item.expected.cents) : undefined;
  return (
    <article className="border border-foreground/10 p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <span className="font-display text-2xl leading-none text-muted-foreground" aria-hidden="true">
          {String(index + 1).padStart(2, "0")}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-medium">{item.label}</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{item.note}</p>

          {item.expected || item.actual ? (
            <dl className="mt-4 grid grid-cols-2 gap-3 sm:max-w-md sm:grid-cols-3">
              {item.expected ? (
                <div className="border border-foreground/10 bg-foreground/[0.025] p-3">
                  <dt className="text-xs text-muted-foreground">Expected</dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">{fmt(item.expected)}</dd>
                </div>
              ) : null}
              {item.actual ? (
                <div className="border border-foreground/10 bg-foreground/[0.025] p-3">
                  <dt className="text-xs text-muted-foreground">Charged</dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">{fmt(item.actual)}</dd>
                </div>
              ) : null}
              {diff && diff.cents !== 0 ? (
                <div className="col-span-2 border border-foreground/10 bg-foreground/[0.025] p-3 sm:col-span-1">
                  <dt className="text-xs text-muted-foreground">Difference</dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">{fmtSigned(diff)}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}

          {ref ? (
            <figure className="mt-4 border-l-2 border-[#eca8d6] pl-4">
              {ref.excerpt ? <blockquote className="text-sm leading-relaxed">{ref.excerpt}</blockquote> : null}
              <figcaption className="mt-2 text-xs text-muted-foreground">
                {PROVENANCE_LABEL[ref.provenance]}
                {refLine ? ` · ${refLine}` : ""}
              </figcaption>
            </figure>
          ) : null}
        </div>
      </div>
    </article>
  );
}
