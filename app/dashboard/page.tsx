"use client";
// Dashboard (Lane 1): this month's audit, the line-by-line reconciliation, findings to review, trend and checks.
import { CheckIcon, CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import { AppLink } from "@/components/app-link";
import { FindingCard } from "@/components/app/finding-card";
import { PageHeader, SectionLabel } from "@/components/app/page-header";
import { SpendTrend } from "@/components/app/spend-trend";
import { ErrorBlock, LoadingBlock } from "@/components/app/states";
import { Stat } from "@/components/app/stat";
import { buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { useApi } from "@/components/use-api";
import { api } from "@/lib/api";
import type { AuditResult, DashboardSummary, MonthlyReconciliation } from "@/lib/contracts";
import { fmt, fmtSigned, formatDate, formatPeriod } from "@/lib/ui";
import { cn } from "@/lib/utils";

export default function DashboardPage() {
  const summary = useApi(api.dashboard);
  const audit = useApi(api.audit);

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
  return <Dashboard summary={summary.data} audit={audit.data} />;
}

function Dashboard({ summary, audit }: { summary: DashboardSummary; audit: AuditResult }) {
  const month = summary.currentMonth;
  const clean = audit.status === "clean";
  const open = audit.findings.filter((f) => f.status !== "dismissed");
  const passed = audit.checked.filter((c) => c.passed).length;
  const draftAll =
    open.length > 1 ? `/inquiries/new?findings=${open.map((f) => encodeURIComponent(f.id)).join(",")}` : undefined;

  return (
    <>
      <PageHeader
        eyebrow={`${formatPeriod(month.period)} audit`}
        title={clean ? "Everything matches your lease." : "A few charges are worth a second look."}
        description={
          clean
            ? `All ${audit.checked.length} checks passed for ${formatPeriod(month.period)}. Nothing to ask your property manager about.`
            : "These are potential discrepancies with the evidence behind each one. Nothing has been sent to anyone."
        }
      />

      <section aria-label="Summary" className="grid gap-3 lg:grid-cols-12">
        <div className="border border-foreground p-6 sm:p-8 lg:col-span-5">
          {clean ? (
            <>
              <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <CircleCheckIcon className="size-4 text-[#0aac23]" aria-hidden="true" />
                Clean bill of health
              </p>
              <p className="mt-3 text-5xl font-semibold tracking-tight sm:text-6xl">
                {passed}/{audit.checked.length}
              </p>
              <p className="mt-3 text-sm text-muted-foreground">checks passed for {formatPeriod(month.period)}</p>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Potential overcharges to review</p>
              <p className="mt-3 text-5xl font-semibold tracking-tight sm:text-6xl">{fmt(audit.totalPotential)}</p>
              <p className="mt-3 text-sm text-muted-foreground">
                across {open.length} {open.length === 1 ? "finding" : "findings"} in {formatPeriod(month.period)}. A
                potential amount, not a confirmed one.
              </p>
            </>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-3 lg:col-span-7">
          <Stat
            label="Confirmed savings"
            value={fmt(summary.confirmedSavings)}
            valueClassName={summary.confirmedSavings.cents > 0 ? "text-[#0aac23]" : undefined}
            hint="Amounts you confirmed were credited"
          />
          <Stat
            label="Active inquiries"
            value={summary.activeInquiries}
            hint={
              <AppLink href="/inquiries" className="underline underline-offset-4 hover:text-foreground">
                View inquiries
              </AppLink>
            }
          />
          <Stat
            label="Next payment"
            value={summary.nextPaymentDue ? formatDate(summary.nextPaymentDue) : "—"}
            hint={`Rent ${fmt(summary.monthlyRent)} / month`}
            valueClassName="text-2xl"
          />
        </div>
      </section>

      {!clean ? (
        <section aria-label="Findings to review" className="mt-12">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <SectionLabel>To review</SectionLabel>
              <p className="mt-2 text-sm text-muted-foreground">
                Open a finding to see the evidence and draft an inquiry.
              </p>
            </div>
            {draftAll ? (
              <AppLink
                href={draftAll}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full px-4")}
              >
                Draft one inquiry for all {open.length}
              </AppLink>
            ) : null}
          </div>
          <div className="space-y-3">
            {open.map((f) => (
              <FindingCard key={f.id} finding={f} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-12 grid gap-3 lg:grid-cols-2" aria-label="Details">
        <Reconciliation month={month} />
        <div className="border border-foreground/10 p-5 sm:p-6">
          <SectionLabel>Billed vs. expected</SectionLabel>
          <p className="mt-2 mb-2 text-sm text-muted-foreground">
            The last {summary.trend.length} months. Expected comes from your lease.
          </p>
          <SpendTrend points={summary.trend} />
        </div>
      </section>

      <section className="mt-3 grid gap-3 lg:grid-cols-3" aria-label="Checks and rent health">
        <div className="border border-foreground/10 p-5 sm:p-6 lg:col-span-2">
          <SectionLabel>What we checked</SectionLabel>
          <ul className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {audit.checked.map((c) => (
              <li key={c.rule} className="flex items-start gap-3 text-sm">
                {c.passed ? (
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-[#0aac23]" aria-hidden="true" />
                ) : (
                  <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-[#f18a59]" aria-hidden="true" />
                )}
                <span>
                  {c.label}
                  {c.passed ? (
                    <span className="sr-only"> (passed)</span>
                  ) : (
                    <span className="ml-2 text-xs text-muted-foreground">Needs review</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
            Every check is plain code run on your records. AI only explains the results and drafts the message you
            approve.
          </p>
        </div>
        <div className="border border-foreground/10 p-5 sm:p-6">
          <SectionLabel>Rent health</SectionLabel>
          <p className="mt-4 text-3xl font-semibold tracking-tight">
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
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            A simple score based on your audit results.
          </p>
        </div>
      </section>
    </>
  );
}

function Reconciliation({ month }: { month: MonthlyReconciliation }) {
  const rows: [string, string][] = [
    ["Rent", fmt(month.rent)],
    ["Recurring fees", fmt(month.fees)],
    ["Utilities", fmt(month.utilities)],
    ["Concessions", month.concessions.cents === 0 ? "—" : `−${fmt(month.concessions)}`],
  ];
  const diff = month.discrepancy;
  return (
    <div className="border border-foreground/10 p-5 sm:p-6">
      <SectionLabel>{formatPeriod(month.period)}, line by line</SectionLabel>
      <p className="mt-2 text-sm text-muted-foreground">Expected = rent + fees + utilities − concessions.</p>
      <Table className="mt-3">
        <TableBody>
          {rows.map(([label, value]) => (
            <TableRow key={label}>
              <TableCell>{label}</TableCell>
              <TableCell className="text-right tabular-nums">{value}</TableCell>
            </TableRow>
          ))}
          <TableRow className="border-t border-foreground/30">
            <TableCell className="font-medium">Expected</TableCell>
            <TableCell className="text-right font-medium tabular-nums">{fmt(month.expected)}</TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="font-medium">Billed</TableCell>
            <TableCell className="text-right font-medium tabular-nums">{fmt(month.actual)}</TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="font-medium">Difference</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">
              {diff.cents === 0 ? "Matches" : fmtSigned(diff)}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
