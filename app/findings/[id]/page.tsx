"use client";

import { ChevronLeftIcon, ArrowRightIcon, ChevronDownIcon, PenLineIcon } from "lucide-react";
import { useParams } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { ConfidenceBadge, InquiryStatusDot } from "@/components/app/badges";
import { EvidenceCard } from "@/components/app/evidence-card";
import { ApiBoundary, EmptyBlock } from "@/components/app/states";
import { buttonVariants } from "@/components/ui/button";
import { useApi, useFixture, type ApiResult } from "@/components/use-api";
import { api } from "@/lib/api";
import type { Finding, InquiryThread } from "@/lib/contracts";
import { ACTIVE_STATUSES, KIND_LABEL, sumMoney } from "@/lib/ui";
import { cn } from "@/lib/utils";

export default function FindingPage() {
  const { id } = useParams<{ id: string }>();
  const fixture = useFixture();
  return <FindingDetail key={`${fixture}:${id}`} id={id} />;
}

function FindingDetail({ id }: { id: string }) {
  const audit = useApi(api.audit);
  const explanation = useApi((f) => api.explainFinding(id, f), [id]);
  const threads = useApi(api.inquiries);

  return (
    <>
      <AppLink
        href="/dashboard"
        className="group mb-3 inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground motion-safe:transition-colors sm:mb-5"
      >
        <ChevronLeftIcon
          className="size-4 motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5"
          aria-hidden="true"
        />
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
          const monthTotal = sumMoney(a.findings.filter((f) => f.period === finding.period).map((f) => f.recoverable));

          return (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 sm:mb-4 sm:gap-x-5">
                <span className="inline-flex items-center gap-3 font-mono text-xs tracking-[0.14em] text-muted-foreground uppercase">
                  <span className="hidden h-px w-8 bg-foreground/30 sm:block" aria-hidden="true" />
                  {KIND_LABEL[finding.kind]}
                  {a.source === "fixture" ? " · Demo data" : ""}
                </span>
                <ConfidenceBadge confidence={finding.confidence} />
              </div>
              <h1 className="mb-6 max-w-2xl font-display text-[2rem] leading-[1.05] tracking-tight text-balance wrap-anywhere sm:mb-9 sm:text-5xl">
                {finding.title}
              </h1>

              <EvidenceCard finding={finding} monthTotal={monthTotal} />
              <Decision finding={finding} threads={threads} />

              <details className="group border-y border-foreground/15">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 font-medium hover:text-[#eca8d6] motion-safe:transition-colors [&::-webkit-details-marker]:hidden">
                  Why was this flagged?
                  <ChevronDownIcon
                    aria-hidden="true"
                    className="size-4 group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-200"
                  />
                </summary>
                <div className="max-w-3xl space-y-3 pb-5 text-sm leading-relaxed wrap-anywhere motion-safe:group-open:animate-in motion-safe:group-open:fade-in motion-safe:group-open:slide-in-from-top-1 motion-safe:duration-200">
                  {explanation.status === "loading" ? (
                    <p role="status">Loading explanation…</p>
                  ) : explanation.status === "error" ? (
                    <p>The explanation is unavailable. You can still check the sources above.</p>
                  ) : (
                    <p>{explanation.data.explanation}</p>
                  )}
                  <p className="text-muted-foreground">
                    Check <span className="font-mono">{finding.rule}</span> ·{" "}
                    {finding.status === "open"
                      ? "Open"
                      : finding.status === "dismissed"
                        ? "Dismissed"
                        : "Inquiry drafted"}
                  </p>
                </div>
              </details>
            </>
          );
        }}
      </ApiBoundary>
    </>
  );
}

function Decision({ finding, threads }: { finding: Finding; threads: ApiResult<InquiryThread[]> }) {
  if (threads.status === "loading") {
    return (
      <p role="status" className="py-6 text-sm text-muted-foreground">
        Checking open inquiries…
      </p>
    );
  }

  // If the lookup fails, the draft endpoint still enforces one open thread per finding.
  const existing =
    threads.status === "ok" &&
    threads.data.find((t) => t.findingIds.includes(finding.id) && ACTIVE_STATUSES.includes(t.status));

  return (
    <section
      className={cn(
        "flex gap-4 py-5 sm:py-8",
        existing ? "items-center justify-between" : "flex-col sm:flex-row sm:items-center sm:justify-between",
      )}
    >
      <div className="space-y-1.5">
        <h2 className="font-display text-xl tracking-tight sm:text-2xl">
          {existing ? "Open inquiry" : "Ask your property manager"}
        </h2>
        {existing ? (
          <InquiryStatusDot status={existing.status} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Review and edit your message first. Nothing is sent without your approval.
          </p>
        )}
      </div>
      <AppLink
        href={
          existing
            ? `/inquiries/${encodeURIComponent(existing.id)}`
            : `/inquiries/new?findings=${encodeURIComponent(finding.id)}`
        }
        className={cn(
          buttonVariants({ size: "lg" }),
          "group h-11 gap-2 rounded-full px-4 motion-reduce:transition-none sm:px-6",
        )}
      >
        {existing ? (
          <>
            View inquiry{" "}
            <ArrowRightIcon
              aria-hidden="true"
              className="motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
            />
          </>
        ) : (
          <>
            <PenLineIcon aria-hidden="true" /> Draft inquiry
          </>
        )}
      </AppLink>
    </section>
  );
}
