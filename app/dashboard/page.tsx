"use client";

import { motion } from "framer-motion";
import { ArrowUpRightIcon, CheckIcon, CircleCheckIcon, FlagIcon, MailIcon } from "lucide-react";
import { useState } from "react";
import { AppLink } from "@/components/app-link";
import { FindingCard } from "@/components/app/finding-card";
import { PageHeader, SectionLabel } from "@/components/app/page-header";
import { SpendTrend } from "@/components/app/spend-trend";
import { ErrorBlock, LoadingBlock } from "@/components/app/states";
import { usePrefersReducedMotion } from "@/components/landing/use-reduced-motion";
import { buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useApi, useFixture } from "@/components/use-api";
import { api } from "@/lib/api";
import type { AuditResult, DashboardSummary, InquiryThread, MonthlyReconciliation } from "@/lib/contracts";
import { ACTIVE_STATUSES, fmt, formatDate, formatPeriod, sumMoney } from "@/lib/ui";
import { cn } from "@/lib/utils";

export default function DashboardPage() {
  // Discard pending requests and the selected month when switching fixtures.
  return <DashboardData key={useFixture()} />;
}

function DashboardData() {
  const summary = useApi(api.dashboard);
  const audit = useApi(api.audit);
  const inquiries = useApi(api.inquiries);

  if (summary.status === "error" || audit.status === "error") {
    const failed = summary.status === "error" ? summary : audit.status === "error" ? audit : undefined;
    return (
      <>
        <PageHeader eyebrow="Dashboard" title="Your housing charges" />
        <ErrorBlock
          message={failed?.status === "error" ? failed.error : "Something went wrong."}
          onRetry={() => {
            summary.reload();
            audit.reload();
            inquiries.reload();
          }}
        />
      </>
    );
  }
  if (summary.status === "loading" || audit.status === "loading") {
    return (
      <>
        <PageHeader eyebrow="Dashboard" title="Checking your charges…" />
        <LoadingBlock rows={4} label="Loading your audit" />
      </>
    );
  }
  return (
    <>
      <Dashboard
        summary={summary.data}
        audit={audit.data}
        threads={inquiries.status === "ok" ? inquiries.data : undefined}
      />
      {inquiries.status === "error" && (
        <ErrorBlock message="We couldn’t check which inquiries are already open." onRetry={inquiries.reload} />
      )}
    </>
  );
}

function Dashboard({
  summary,
  audit,
  threads,
}: {
  summary: DashboardSummary;
  audit: AuditResult;
  threads?: InquiryThread[];
}) {
  const reduced = usePrefersReducedMotion();
  const [period, setPeriod] = useState(summary.currentMonth.period);
  const month = audit.months.find((m) => m.period === period) ?? summary.currentMonth;
  const open = audit.findings.filter((f) => f.status !== "dismissed");
  const findings = open.filter((f) => f.period === month.period);
  const active = new Map(
    threads
      ?.filter((thread) => ACTIVE_STATUSES.includes(thread.status))
      .flatMap((thread) => thread.findingIds.map((id) => [id, thread.status] as const)),
  );
  // The API refuses a batch if even one finding has an open thread.
  const available = findings.filter((finding) => !active.has(finding.id));
  const draftAll =
    threads && available.length > 1
      ? `/inquiries/new?findings=${available.map((f) => encodeURIComponent(f.id)).join(",")}`
      : undefined;
  const matched = !findings.length && month.discrepancy.cents === 0;
  const passed = audit.checked.filter((check) => check.passed).length;

  return (
    <>
      <PageHeader
        eyebrow={audit.source === "fixture" ? "Demo data" : undefined}
        title="Your rent audit"
        actions={
          audit.source === "fixture" && (
            <nav aria-label="Demo scenario" className="flex rounded-full border border-foreground/20 p-1 text-sm">
              {(["issues", "clean"] as const).map((scenario) => (
                <AppLink
                  key={scenario}
                  href={`/dashboard?fixture=${scenario}`}
                  aria-current={scenario === audit.status ? "page" : undefined}
                  className="flex min-h-11 items-center rounded-full px-4 font-medium hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-[#eca8d6] aria-[current=page]:bg-foreground aria-[current=page]:text-background motion-safe:transition-colors"
                >
                  {scenario === "issues" ? "Flagged invoice" : "Clean invoice"}
                </AppLink>
              ))}
            </nav>
          )
        }
      />

      <div className="grid border border-foreground/20 bg-card lg:grid-cols-2">
        <section aria-label="Monthly charges" className="min-w-0 px-4 py-6 sm:p-8">
          <SpendTrend points={summary.trend} selectedPeriod={month.period} onSelectPeriod={setPeriod} />
          {findings.length > 0 && (
            <details className="border-t border-foreground/10 text-sm">
              <summary className="w-fit cursor-pointer py-3 text-muted-foreground hover:text-foreground">
                How we calculated {fmt(month.expected)}
              </summary>
              <Reconciliation month={month} />
            </details>
          )}
        </section>

        <motion.section
          key={month.period}
          initial={reduced ? false : { opacity: 0.4, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.28, ease: "easeOut" }}
          className="min-w-0 border-t border-foreground/15 px-4 py-6 sm:p-8 lg:border-t-0 lg:border-l"
          aria-label={findings.length > 0 ? "Findings to review" : "Charge breakdown"}
        >
          {findings.length > 0 ? (
            <>
              <div className="flex items-baseline justify-between gap-3 border-b border-foreground/20 pb-4">
                <h2 className="font-display text-2xl tracking-tight sm:text-3xl">
                  {findings.length} {findings.length === 1 ? "finding" : "findings"}
                </h2>
                <p className="text-sm font-medium text-[#eca8d6] tabular-nums">
                  {fmt(sumMoney(findings.map((f) => f.recoverable)))} to review
                </p>
              </div>
              <div className="divide-y divide-foreground/10">
                {findings.map((f, index) => (
                  <motion.div
                    key={f.id}
                    initial={reduced ? false : { opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: reduced ? 0 : 0.28, delay: reduced ? 0 : Math.min(index, 5) * 0.055 }}
                  >
                    <FindingCard finding={f} inquiry={active.get(f.id)} />
                  </motion.div>
                ))}
              </div>
              {draftAll && (
                <AppLink href={draftAll} className={cn(buttonVariants(), "mt-4 h-11 rounded-full px-5")}>
                  <MailIcon aria-hidden="true" />
                  Draft inquiry for {available.length} findings
                </AppLink>
              )}
            </>
          ) : (
            <>
              <h2 className="flex items-center gap-2 font-display text-2xl tracking-tight text-primary sm:text-3xl">
                {matched && <CircleCheckIcon className="size-6 shrink-0" aria-hidden="true" />}
                {matched ? "Your charges match" : "No open findings"}
              </h2>
              <p className="mt-3 mb-6 text-sm leading-relaxed text-muted-foreground">
                {matched
                  ? `Your ${formatPeriod(month.period)} invoice matches the expected total. No inquiry needed.`
                  : `Your ${formatPeriod(month.period)} invoice differs from the expected total. No checks flagged a charge for review.`}
              </p>
              <Reconciliation month={month} />
            </>
          )}
        </motion.section>
      </div>

      {open.length > findings.length && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 text-sm">
          <p>Other months with findings</p>
          {audit.months
            .filter((m) => m.period !== month.period && open.some((f) => f.period === m.period))
            .map((m) => (
              <button
                key={m.period}
                className="min-h-11 cursor-pointer text-primary underline underline-offset-4"
                onClick={() => setPeriod(m.period)}
              >
                {formatPeriod(m.period)}
              </button>
            ))}
          <p className="text-muted-foreground">{fmt(audit.totalPotential)} flagged across all months</p>
        </div>
      )}

      <section aria-label="Account summary" className="my-9">
        <dl className="grid gap-5 border-b border-foreground/15 pb-8 tabular-nums sm:grid-cols-3 sm:gap-8">
          <div>
            <dt className="text-sm text-foreground/65">Confirmed savings</dt>
            <dd className="mt-1.5 text-2xl font-medium tracking-tight">{fmt(summary.confirmedSavings)}</dd>
            <dd className="mt-1 text-sm text-muted-foreground">Credits you confirmed across all months</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Active inquiries</dt>
            <dd className="mt-1.5 text-2xl font-medium tracking-tight">{summary.activeInquiries}</dd>
            <dd className="mt-1 text-sm">
              <AppLink
                href="/inquiries"
                className="inline-flex items-center gap-1 text-primary underline underline-offset-4"
              >
                View inquiries <ArrowUpRightIcon className="size-4" aria-hidden="true" />
              </AppLink>
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Next payment</dt>
            <dd className="mt-1.5 text-2xl font-medium tracking-tight">
              {summary.nextPaymentDue ? formatDate(summary.nextPaymentDue) : "—"}
            </dd>
            <dd className="mt-1 text-sm text-muted-foreground">{fmt(summary.monthlyRent)} monthly rent</dd>
          </div>
        </dl>
      </section>

      <section className="grid gap-8 lg:grid-cols-3" aria-label="Checks and rent health">
        <div className="lg:col-span-2">
          <SectionLabel>
            Audit checks · {passed} of {audit.checked.length} passed
          </SectionLabel>
          <ul className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {audit.checked.map((c) => (
              <li key={c.rule} className="flex items-start gap-2.5 text-sm">
                {c.passed ? (
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                ) : (
                  <FlagIcon className="mt-0.5 size-4 shrink-0 text-[#eca8d6]" aria-hidden="true" />
                )}
                <span>
                  {c.label}
                  <span className={c.passed ? "sr-only" : "block text-muted-foreground"}>
                    {c.passed ? " (passed)" : "Needs review"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <SectionLabel>Rent health</SectionLabel>
          <p className="mt-4 text-3xl font-medium tracking-tight">
            {summary.rentScore}
            <span className="text-base font-normal text-muted-foreground"> / 100</span>
          </p>
          <Progress
            value={summary.rentScore}
            className="mt-4"
            aria-label={`Rent health ${summary.rentScore} out of 100`}
          />
          <p className="mt-4 text-sm text-muted-foreground">
            {summary.streakMonths} {summary.streakMonths === 1 ? "month" : "months"} audited in a row.
          </p>
        </div>
      </section>
    </>
  );
}

function Reconciliation({ month }: { month: MonthlyReconciliation }) {
  const rows = [
    ["Base rent", fmt(month.rent)],
    ["Recurring fees", fmt(month.fees)],
    ["Utilities", fmt(month.utilities)],
    ["Concessions", month.concessions.cents === 0 ? "—" : `−${fmt(month.concessions)}`],
    ["Expected total", fmt(month.expected)],
  ];
  return (
    <dl className="divide-y divide-foreground/10 border-t border-foreground/15 tabular-nums">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-3 text-sm last:font-semibold">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
