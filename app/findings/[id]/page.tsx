"use client";
// Finding detail (Lane 1): plain-language explanation, every piece of evidence, and the path to an inquiry.
import { ChevronLeftIcon } from "lucide-react";
import { useParams } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { ConfidenceBadge, StatusDot } from "@/components/app/badges";
import { EvidenceCard } from "@/components/app/evidence-card";
import { PageHeader, SectionLabel } from "@/components/app/page-header";
import { ApiBoundary, EmptyBlock } from "@/components/app/states";
import { Skeleton } from "@/components/ui/skeleton";
import { buttonVariants } from "@/components/ui/button";
import { useApi, type ApiResult } from "@/components/use-api";
import { api } from "@/lib/api";
import type { Finding } from "@/lib/contracts";
import { fmt, formatPeriod, KIND_LABEL } from "@/lib/ui";
import { cn } from "@/lib/utils";

export default function FindingPage() {
  const { id } = useParams<{ id: string }>();
  const audit = useApi((f) => api.audit(f), [id]);
  const explanation = useApi((f) => api.explainFinding(id, f), [id]);

  return (
    <>
      <AppLink
        href="/dashboard"
        className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeftIcon className="size-4" aria-hidden="true" />
        Dashboard
      </AppLink>
      <ApiBoundary state={audit}>
        {(a) => {
          const finding = a.findings.find((f) => f.id === id);
          if (!finding) {
            return (
              <EmptyBlock
                title="We couldn't find that finding"
                description="It may belong to a different month or demo scenario."
                action={{ href: "/dashboard", label: "Back to the dashboard" }}
              />
            );
          }
          return <FindingView finding={finding} explanation={explanation} />;
        }}
      </ApiBoundary>
    </>
  );
}

function FindingView({ finding, explanation }: { finding: Finding; explanation: ApiResult<{ explanation: string }> }) {
  return (
    <>
      <PageHeader eyebrow={`${KIND_LABEL[finding.kind]} · ${formatPeriod(finding.period)}`} title={finding.title} />
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-10 lg:col-span-8">
          <section>
            <SectionLabel>Why this is flagged</SectionLabel>
            <div className="mt-4 border-l-2 border-[#eca8d6] pl-5">
              {explanation.status === "loading" ? (
                <div className="space-y-2" role="status" aria-busy="true">
                  <span className="sr-only">Loading explanation</span>
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-11/12" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              ) : explanation.status === "error" ? (
                <p className="text-sm text-muted-foreground">
                  The written explanation isn&apos;t available right now. The evidence below is still accurate.
                </p>
              ) : (
                <p className="text-base leading-relaxed">{explanation.data.explanation}</p>
              )}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Written from the evidence below. It describes a potential discrepancy and is not legal advice.
            </p>
          </section>

          <section aria-label="Evidence">
            <SectionLabel>Evidence</SectionLabel>
            <div className="mt-4 space-y-3">
              {finding.evidence.map((item, i) => (
                <EvidenceCard key={`${item.label}-${i}`} item={item} index={i} />
              ))}
            </div>
          </section>
        </div>

        <aside className="lg:col-span-4">
          <div className="space-y-5 border border-foreground p-6 lg:sticky lg:top-24">
            <div>
              <p className="text-sm text-muted-foreground">Potential amount</p>
              <p className="mt-1 text-4xl font-semibold tracking-tight">{fmt(finding.recoverable)}</p>
              <p className="mt-2 text-sm text-muted-foreground">Potential, not confirmed.</p>
            </div>
            <dl className="space-y-3 border-t border-foreground/10 pt-5 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">Confidence</dt>
                <dd>
                  <ConfidenceBadge confidence={finding.confidence} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">Status</dt>
                <dd>
                  {finding.status === "open" ? (
                    <StatusDot tone="warning" label="Open" />
                  ) : finding.status === "inquiry_drafted" ? (
                    <StatusDot tone="info" label="Inquiry drafted" />
                  ) : (
                    <StatusDot tone="neutral" label="Dismissed" />
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">Check</dt>
                <dd className="font-mono text-xs">{finding.rule}</dd>
              </div>
            </dl>
            <div className="space-y-3 border-t border-foreground/10 pt-5">
              <AppLink
                href={`/inquiries/new?findings=${encodeURIComponent(finding.id)}`}
                className={cn(buttonVariants({ size: "lg" }), "h-11 w-full rounded-full text-sm")}
              >
                Draft an inquiry
              </AppLink>
              <p className="text-xs leading-relaxed text-muted-foreground">
                You&apos;ll review and edit the message first. Nothing is sent unless you approve it.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
