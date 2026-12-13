import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "./use-reduced-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleCheck,
  FileText,
  LockKeyhole,
  MousePointer2,
  Mail,
  ScanLine,
} from "lucide-react";
import { SpendTrend } from "@/components/app/spend-trend";
import { EvidenceCard } from "@/components/app/evidence-card";
import { Button } from "@/components/ui/button";
import { formatPeriod, money } from "@/lib/ui";
import { cn } from "@/lib/utils";
import {
  SCENARIOS,
  draftFor,
  findingFor,
  getInvoice,
  getRent,
  usd,
  type DemoFinding,
  type DemoInvoice,
  type DemoLine,
  type Scenario,
} from "./audit-demo-data";

const heading = "font-display text-3xl leading-tight tracking-tight sm:text-4xl";
const cta = "min-h-11 gap-2 rounded-full px-5";
const caption = "font-mono text-xs tracking-widest text-muted-foreground uppercase";

export function Portal({
  scenario,
  opening,
  openInvoice,
  animate,
  next,
}: {
  scenario: Scenario;
  opening: boolean;
  openInvoice: () => void;
  animate: boolean;
  next: () => void;
}) {
  const { invoice, line } = getRent(scenario);
  const period = formatPeriod(invoice.period);
  const paused = opening && !animate;
  const source = useRef<HTMLButtonElement>(null);
  const extracted = useRef<HTMLDivElement>(null);
  // Position the copied row over its source before the CSS transition. This also
  // handles a phone, where the comparison is below the PDF instead of beside it.
  useLayoutEffect(() => {
    if (opening || !source.current || !extracted.current) return;
    const from = source.current.getBoundingClientRect();
    const to = extracted.current.getBoundingClientRect();
    const style = extracted.current.style;
    style.setProperty("--dx", from.left - to.left + "px");
    style.setProperty("--dy", from.top - to.top + (from.height - to.height) / 2 + "px");
    style.setProperty("--scale", String(from.width / to.width));
  }, [opening]);
  return (
    <div className="grid items-center gap-6 md:grid-cols-[1.15fr_1fr] md:gap-8 lg:gap-16">
      <div className="min-w-0 overflow-hidden rounded-xl border border-white/20 bg-white/[.035]">
        <div className="relative flex min-h-11 items-center justify-center border-b border-white/15 bg-white/[.035] text-[13px] font-medium">
          <span className="absolute left-4 flex gap-1.5 max-[375px]:hidden" aria-hidden>
            {[1, 2, 3].map((n) => (
              <span key={n} className="size-2 rounded-full bg-white/30" />
            ))}
          </span>
          Sample portal walkthrough
        </div>
        <div className="p-3 sm:p-6">
          <div className="mb-3 flex items-center gap-2 font-mono text-xs text-white/75">
            <FileText aria-hidden className="size-4 shrink-0" />
            {invoice.source.doc}
          </div>
          {opening ? (
            <div className="relative min-h-72 border border-white/15 bg-black p-4 sm:min-h-80 sm:p-6">
              <p className={caption}>Resident portal</p>
              <h3 className={cn(heading, "mt-2 mb-4")}>Statements</h3>
              <button
                onClick={openInvoice}
                className="portal-row relative flex min-h-14 w-full flex-wrap items-center justify-between gap-2 border border-[#eca8d6]/60 bg-[#eca8d6]/10 px-3 py-2 text-sm sm:text-base"
              >
                {period} <span className="text-sm text-[#eca8d6]">{animate ? "Opening PDF…" : "Open PDF"}</span>
                <MousePointer2
                  className="portal-pointer absolute right-[18%] top-1/2 size-7 fill-white text-black"
                  aria-hidden
                />
                <span
                  className="portal-click absolute right-[18%] top-1/2 size-6 rounded-full border border-[#eca8d6]"
                  aria-hidden
                />
              </button>
              {SCENARIOS[scenario].dashboard.trend
                .slice(-3, -1)
                .reverse()
                .map((point) => (
                  <div
                    key={point.period}
                    className="flex justify-between border-b border-white/15 px-3 py-3 text-sm text-muted-foreground"
                  >
                    <span>{formatPeriod(point.period)}</span>
                    <span>{usd(point.actual)}</span>
                  </div>
                ))}
            </div>
          ) : (
            <div className="pdf-arrival min-h-72 border border-white/20 bg-[#111113] px-4 py-5 sm:min-h-80 sm:px-6">
              <div className="flex items-start justify-between">
                <h3 className="font-display text-2xl tracking-tight sm:text-3xl">Rent invoice</h3>
                <span className="border border-white/20 px-2 py-1 font-mono text-[11px] text-white/70">PDF</span>
              </div>
              <p className="mb-4 text-sm text-muted-foreground">{period}</p>
              <p className="flex justify-between border-t border-white/15 pt-3 pb-2 text-xs text-muted-foreground">
                <span>Description</span>
                <span>Amount</span>
              </p>
              <button
                ref={source}
                onClick={next}
                className="scan-target relative -mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-2 overflow-hidden border border-[#eca8d6]/60 bg-[#eca8d6]/10 px-2 text-base font-medium text-white select-text hover:bg-[#eca8d6]/20"
              >
                <ScanLine className="size-4 text-[#eca8d6]" aria-hidden />
                {line.description}
                <span className="ml-auto font-mono text-[#eca8d6]">{usd(line.amount)}</span>
                <i aria-hidden className="row-scan" />
              </button>
              {invoice.lines
                .filter((item) => item.category !== "rent")
                .slice(0, 2)
                .map((item) => (
                  <p key={item.id} className="flex justify-between border-b border-white/15 py-2 text-sm text-white/70">
                    <span>{item.description}</span>
                    <span className="font-mono">{usd(item.amount)}</span>
                  </p>
                ))}
              <p className="mt-3 text-xs text-muted-foreground">
                Invoice excerpt · {invoice.lines.length} lines in total
              </p>
            </div>
          )}
        </div>
      </div>
      <div className="max-w-lg">
        <p className={cn(caption, "mb-4 flex items-center gap-2")}>
          <span aria-hidden className="size-1.5 rounded-full bg-[#eca8d6]" /> Sample agent · 01 / 04
        </p>
        <h3 className="text-balance text-3xl leading-[1.05] tracking-tight lg:text-5xl">
          {opening ? (paused ? "Retrieval paused" : "Opening the statement…") : "Start with the invoice."}
        </h3>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">
          {opening
            ? "Recoup is opening the December statement in a simulated resident portal."
            : "Recoup found the base rent on your December statement. Compare the highlighted row with your lease."}
        </p>
        <div ref={extracted} key={opening ? "retrieving" : "extracted"} className="my-5 border-y border-white/15">
          {opening ? (
            <div className="flex min-h-16 items-center gap-3 text-sm">
              <FileText aria-hidden className="size-4" />
              December statement
              <span className="ml-auto font-mono text-xs text-[#eca8d6]">{paused ? "Paused" : "Reading…"}</span>
            </div>
          ) : (
            <div className="extracted-line pointer-events-none relative flex min-h-16 origin-left items-center gap-3 px-2">
              <Check aria-hidden className="size-4 text-[#eca8d6]" />
              <span>{line.description}</span>
              <span className="ml-auto font-mono text-lg text-[#eca8d6]">{usd(line.amount)}</span>
            </div>
          )}
        </div>
        <Button className={cta} onClick={opening ? openInvoice : next}>
          {opening ? "Open statement" : "Compare with lease"} <ArrowRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}

type Decision = { review: () => void };
export function Comparison({
  scenario,
  finding,
  animate,
  history,
  review,
}: Decision & { scenario: Scenario; finding?: DemoFinding; animate: boolean; history: () => void }) {
  const { source, line, invoice, leaseAmount } = getRent(scenario);
  const { audit } = SCENARIOS[scenario];
  return (
    <>
      <h3 className={cn(heading, "mb-4 max-sm:text-[26px] sm:mb-5")}>
        {finding?.title ?? "Your base rent matches the lease."}
      </h3>
      <div className="compare-sources" data-auto={animate}>
        {finding ? (
          <EvidenceCard finding={finding} monthTotal={money(audit.totalPotential.cents)} />
        ) : (
          <div className="grid divide-y divide-white/15 border border-white/20 bg-white/[.025] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            <div data-source="invoice" className="p-5 sm:p-7">
              <p className={caption}>Invoice · {formatPeriod(invoice.period)}</p>
              <p className="my-4 flex justify-between gap-2 border border-primary/50 bg-secondary p-3 text-lg font-medium text-primary">
                <span>{line.description}</span>
                {usd(line.amount)}
              </p>
              <p className="text-sm text-muted-foreground">{invoice.source.doc}</p>
            </div>
            <div data-source="basis" className="p-5 sm:p-7">
              <p className={caption}>
                Lease · {source.section} · p. {source.page}
              </p>
              <p className="my-4 flex justify-between gap-2 border-y p-3 text-lg font-medium">
                <span>{line.description}</span>
                {usd(leaseAmount)}
              </p>
              <blockquote className="font-display text-xl">“{source.excerpt}”</blockquote>
            </div>
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 sm:mt-5 sm:gap-4">
        <Button variant="outline" className={cn(cta, "max-sm:px-3")} onClick={history}>
          See charge history <ArrowRight aria-hidden />
        </Button>
        {finding && (
          <>
            <p className="order-last text-sm text-muted-foreground max-sm:w-full sm:order-none sm:ml-auto">
              You review every inquiry. This sample sends nothing.
            </p>
            <Button className={cn(cta, "max-sm:px-3")} onClick={review}>
              <Mail aria-hidden />
              Draft inquiry
            </Button>
          </>
        )}
      </div>
    </>
  );
}

export function ChargeHistory({
  scenario,
  invoice,
  selected,
  select,
  month,
  review,
}: Decision & {
  scenario: Scenario;
  invoice: DemoInvoice;
  selected: DemoLine;
  select: (id: string) => void;
  month: (period: string) => void;
}) {
  const { dashboard } = SCENARIOS[scenario];
  const current = invoice.period === dashboard.currentMonth.period;
  const finding = current && findingFor(scenario, selected);
  return (
    <div className="grid divide-y divide-white/15 border border-white/20 bg-white/[.025] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
      <div className="min-w-0 p-4 sm:p-7">
        <SpendTrend points={dashboard.trend} selectedPeriod={invoice.period} onSelectPeriod={month} />
        <p className="border-t pt-4 text-sm leading-relaxed text-muted-foreground">
          Confirmed savings to date{" "}
          <strong className="float-right font-medium text-foreground">{usd(dashboard.confirmedSavings)}</strong>
        </p>
      </div>
      <div className="min-w-0 p-4 sm:p-7">
        <h3 className="mb-3 font-display text-2xl tracking-tight sm:text-3xl">Invoice lines</h3>
        <p className="flex gap-3 border-b pb-2 text-xs text-muted-foreground">
          <span>Charge</span>
          <span className="ml-auto">Billed</span>
          <span className="w-20 text-right">To review</span>
        </p>
        <div key={invoice.period} className="audit-lines">
          {invoice.lines.map((item) => {
            const flag = findingFor(scenario, item);
            return flag ? (
              <button
                key={item.id}
                className={cn(
                  "flex min-h-11 w-full items-center gap-3 border-b py-2 text-left text-sm select-text hover:bg-secondary",
                  item.id === selected.id && "bg-[#eca8d6]/10 font-medium text-[#eca8d6]",
                )}
                aria-label={`Inspect ${item.description}, ${usd(item.amount)} billed, ${usd(flag.recoverable)} flagged`}
                onClick={() => select(item.id)}
              >
                <span>{item.description}</span>
                <span className="ml-auto">{usd(item.amount)}</span>
                <span className="flex w-20 shrink-0 items-center justify-end gap-1 font-medium text-[#eca8d6]">
                  +{usd(flag.recoverable)}
                  <ChevronRight className="size-4" aria-hidden />
                </span>
              </button>
            ) : (
              <div key={item.id} className="flex min-h-11 items-center gap-3 border-b py-2 text-sm">
                <span>{item.description}</span>
                <span className="ml-auto">{usd(item.amount)}</span>
                <span className="w-20 shrink-0 text-right text-muted-foreground">Matched</span>
              </div>
            );
          })}
        </div>
        {finding ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <p>
              <strong>{selected.description}</strong> · {usd(finding.recoverable)} of{" "}
              {usd(dashboard.potentialOvercharges)} flagged
            </p>
            <Button className={cta} onClick={review}>
              Review draft <ArrowRight aria-hidden />
            </Button>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-primary">All {invoice.lines.length} charges match.</p>
            {current ? (
              <Button className={cta} onClick={review}>
                View audit result <ArrowRight aria-hidden />
              </Button>
            ) : (
              <Button variant="outline" className={cta} onClick={() => month(dashboard.currentMonth.period)}>
                Back to December
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function DraftReview({
  finding,
  line,
  body,
  edit,
  evidence,
}: {
  finding: DemoFinding;
  line: DemoLine;
  body?: string;
  edit: (text: string) => void;
  evidence: () => void;
}) {
  const draft = draftFor(finding);
  const reduced = usePrefersReducedMotion();
  const [written, setWritten] = useState(0);
  const [focused, setFocused] = useState(false);
  // The real editor always has the full value. Only the non-interactive visual
  // layer types the first draft, and focusing the field dismisses it immediately.
  const typing = body === undefined && !reduced && !focused && written < draft.body.length;
  useEffect(() => {
    if (!typing) return;
    const started = performance.now();
    let id: number;
    function tick(now: number) {
      const length = Math.floor(Math.max(0, now - started) / 9);
      setWritten(length);
      if (length < draft.body.length) id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [draft.body.length, typing]);
  return (
    <div className="grid items-start gap-6 md:grid-cols-[1.85fr_1fr] lg:gap-10">
      <div className="min-w-0 border border-white/20 bg-white/[.025] p-5 sm:px-8 sm:py-7">
        <h3 className={heading}>Review your draft</h3>
        <dl className="mt-3 divide-y border-y text-sm sm:text-base">
          {[
            ["To", draft.to],
            ["Subject", draft.subject],
          ].map(([label, value]) => (
            <div key={label} className="grid grid-cols-[4rem_1fr] items-baseline gap-1 py-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
        <label htmlFor="sample-message" className="mt-4 mb-2 block text-sm text-muted-foreground">
          Message
        </label>
        <div className="relative">
          {typing && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 whitespace-pre-wrap wrap-anywhere text-base leading-relaxed"
            >
              {draft.body.slice(0, written)}
              <span className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 bg-[#eca8d6]" />
            </div>
          )}
          <textarea
            onFocus={() => setFocused(true)}
            id="sample-message"
            className={cn(
              "block min-h-60 w-full resize-y bg-transparent [field-sizing:content] text-base leading-relaxed",
              typing && "text-transparent",
            )}
            value={body ?? draft.body}
            onChange={(e) => edit(e.target.value)}
          />
        </div>
      </div>
      <div className="md:pt-6">
        <p className={caption}>Selected charge</p>
        <div className="my-4 flex justify-between gap-3 border-y py-4 font-medium">
          <span>{line.description}</span>
          <span className="text-[#eca8d6]">+{usd(finding.recoverable)}</span>
        </div>
        <button
          className="inline-flex min-h-11 items-center gap-2 font-medium text-primary hover:underline"
          onClick={evidence}
        >
          <FileText className="size-4" aria-hidden /> View evidence
        </button>
        <p className="mt-5 flex gap-2 text-sm leading-relaxed text-muted-foreground">
          <LockKeyhole className="mt-1 size-4 shrink-0" aria-hidden />
          This sample ends at review. Nothing is sent. In the app, you approve the final message before sending.
        </p>
      </div>
    </div>
  );
}

export function Matched() {
  const { audit, dashboard } = SCENARIOS.clean;
  return (
    <div className="grid items-center gap-8 border border-white/20 bg-white/[.025] p-5 sm:p-9 md:grid-cols-2 md:gap-16">
      <div>
        <CircleCheck className="audit-check mb-5 size-9 text-[#eca8d6]" aria-hidden />
        <h3 className={heading}>Everything matches.</h3>
        <p className="mt-2 text-muted-foreground">
          All {audit.checked.length} checks passed. No need to contact your property manager.
        </p>
        <dl className="mt-5 space-y-3 border-y py-5">
          <div className="flex justify-between">
            <dt>Expected</dt>
            <dd>{usd(dashboard.currentMonth.expected)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Billed</dt>
            <dd>{usd(getInvoice("clean").total)}</dd>
          </div>
          <div className="flex justify-between font-medium text-primary">
            <dt>Difference</dt>
            <dd>{usd(dashboard.currentMonth.discrepancy)}</dd>
          </div>
        </dl>
        <Link
          href="/dashboard?fixture=clean"
          prefetch={false}
          className="mt-4 inline-flex min-h-11 items-center gap-2 font-medium text-primary hover:underline"
        >
          Open clean dashboard <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      </div>
      <ul className="audit-lines divide-y">
        {audit.checked.map((c) => (
          <li key={c.rule} className="flex items-center gap-3 py-3">
            <Check className="size-4 shrink-0 text-primary" aria-hidden />
            {c.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
