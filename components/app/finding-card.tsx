"use client";
import { ChevronRightIcon } from "lucide-react";
import { AppLink } from "@/components/app-link";
import { ConfidenceBadge, StatusDot } from "@/components/app/badges";
import type { Finding } from "@/lib/contracts";
import { fmt, formatPeriod, KIND_LABEL } from "@/lib/ui";

export function FindingCard({ finding }: { finding: Finding }) {
  const n = finding.evidence.length;
  return (
    <AppLink
      href={`/findings/${encodeURIComponent(finding.id)}`}
      className="group flex items-center gap-4 border border-foreground/10 p-5 transition-colors hover:border-foreground/30 hover:bg-foreground/[0.02] sm:p-6"
    >
      <div className="min-w-0 flex-1">
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground">
          {KIND_LABEL[finding.kind]} · {formatPeriod(finding.period)}
        </p>
        <h3 className="mt-2 text-balance text-lg font-medium leading-snug">{finding.title}</h3>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <ConfidenceBadge confidence={finding.confidence} />
          <span className="text-sm text-muted-foreground">
            {n} {n === 1 ? "piece" : "pieces"} of evidence
          </span>
          {finding.status === "inquiry_drafted" ? <StatusDot tone="info" label="Inquiry drafted" /> : null}
          {finding.status === "dismissed" ? <StatusDot tone="neutral" label="Dismissed" /> : null}
        </div>
      </div>
      <div className="text-right">
        <p className="text-xl font-semibold tracking-tight">{fmt(finding.recoverable)}</p>
        <p className="text-xs text-muted-foreground">potential</p>
      </div>
      <ChevronRightIcon
        className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        aria-hidden="true"
      />
    </AppLink>
  );
}
