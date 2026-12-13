import { ChevronRightIcon } from "lucide-react";
import { AppLink } from "@/components/app-link";
import type { Finding, InquiryStatus } from "@/lib/contracts";
import { CONFIDENCE_LABEL, fmt, fmtSigned, INQUIRY_STATUS } from "@/lib/ui";

export function FindingCard({ finding, inquiry }: { finding: Finding; inquiry?: InquiryStatus }) {
  const rent =
    finding.kind === "rent_mismatch" && finding.evidence.find((item) => item.lineId && item.actual && item.expected);
  return (
    <AppLink
      href={`/findings/${encodeURIComponent(finding.id)}`}
      className="group flex items-center gap-3 py-3.5 hover:text-[#eca8d6] focus-visible:text-[#eca8d6] focus-visible:outline-2 focus-visible:outline-[#eca8d6] motion-safe:transition-colors sm:gap-5"
    >
      <div className="min-w-0 flex-1">
        <h3 className="text-pretty font-medium leading-snug">{rent ? "Base rent" : finding.title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {rent && rent.actual && rent.expected ? (
            <>
              Lease {fmt(rent.expected)} · Billed {fmt(rent.actual)}
            </>
          ) : (
            CONFIDENCE_LABEL[finding.confidence]
          )}
          {inquiry ? (
            <span className="block text-primary sm:inline">
              <span className="hidden sm:inline"> · </span>
              {INQUIRY_STATUS[inquiry].label}
            </span>
          ) : null}
        </p>
      </div>
      <span className="shrink-0 text-right text-lg font-medium tracking-tight text-[#eca8d6] tabular-nums">
        <span className="sr-only">Potential difference </span>
        {fmtSigned(finding.recoverable)}
      </span>
      <ChevronRightIcon
        className="size-4 shrink-0 text-muted-foreground group-hover:text-[#eca8d6] motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
        aria-hidden="true"
      />
    </AppLink>
  );
}
