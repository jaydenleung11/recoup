"use client";
// Interactive sample audit for the landing page: run the checks on a fictional December invoice, open the
// evidence behind each flag, and watch an inquiry get drafted. Everything is sample data (see audit-demo-data.ts).
import { ArrowUpRight, Check, FileText, Flag, Loader2, Lock, RotateCcw, Play } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { SCENARIOS, usd, type DemoFinding, type DemoLine, type Scenario } from "./audit-demo-data";
import { usePrefersReducedMotion } from "./use-reduced-motion";

const ROW_HEIGHT = 56; // px. Must match the h-14 on invoice rows; the scan band is positioned from it.
const STEP_MS = 420;

const CLEAN_CHECKS = [
  "Rent matches the lease",
  "No duplicate charges",
  "No late fees on on-time payments",
  "Every fee is documented in the lease",
  "Utilities within normal range",
];

function draftFor(finding: DemoFinding) {
  return `Hello,\n\n${finding.inquiry}\n\nThank you,\nAlex Demo`;
}

function CountUp({ target, reduced }: { target: number; reduced: boolean }) {
  const [value, setValue] = useState(reduced ? target : 0);
  useEffect(() => {
    if (reduced) return;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, reduced]);
  return <>{usd(reduced ? target : value)}</>;
}

export function AuditDemo() {
  const reduced = usePrefersReducedMotion();
  const [scenario, setScenario] = useState<Scenario>("issues");
  const [step, setStep] = useState<number | null>(null); // null = not run yet; n = lines examined so far
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [typed, setTyped] = useState<number | null>(null); // null = no draft yet; else characters shown
  const [isVisible, setIsVisible] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);

  const { lines, billed, expected } = SCENARIOS[scenario];
  const flagged = lines.filter((line): line is DemoLine & { finding: DemoFinding } => Boolean(line.finding));
  const excess = flagged.reduce((sum, line) => sum + line.finding.excess, 0);
  const running = step !== null && step < lines.length;
  const finished = step !== null && step >= lines.length;
  const selected = finished ? (flagged.find((line) => line.id === selectedId) ?? flagged[0]) : undefined;
  const draft = selected ? draftFor(selected.finding) : "";

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setIsVisible(true);
      },
      { threshold: 0.1 },
    );
    if (sectionRef.current) observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, []);

  // Advance the scan one line at a time.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setStep((s) => (s === null ? s : s + 1)), STEP_MS);
    return () => window.clearInterval(id);
  }, [running]);

  // Type the draft out a few characters at a time.
  useEffect(() => {
    if (typed === null || typed >= draft.length) return;
    const id = window.setTimeout(() => setTyped((t) => (t === null ? t : Math.min(draft.length, t + 3))), 16);
    return () => window.clearTimeout(id);
  }, [typed, draft]);

  function run() {
    setSelectedId(null);
    setTyped(null);
    setStep(reduced ? lines.length : 0);
  }

  function chooseScenario(next: Scenario) {
    setScenario(next);
    setStep(null);
    setSelectedId(null);
    setTyped(null);
  }

  function select(id: string) {
    setSelectedId(id);
    setTyped(null);
  }

  const scanTop = Math.min(step ?? 0, lines.length - 1) * ROW_HEIGHT;

  return (
    <section
      id="demo"
      ref={sectionRef}
      className="relative overflow-hidden border-b border-foreground/10 py-24 lg:py-32"
    >
      <div className="mx-auto max-w-[1400px] px-6 lg:px-12">
        <div className="mb-12 grid items-end gap-8 lg:mb-16 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="mb-6 inline-flex items-center gap-3 font-mono text-sm text-muted-foreground">
              <span className="h-px w-12 bg-foreground/30" />
              Try it
            </span>
            <h2
              className={cn(
                "text-balance font-display text-5xl leading-[0.95] tracking-tight transition-all duration-1000 md:text-7xl lg:text-[104px]",
                isVisible ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0",
              )}
            >
              Run an audit.
              <br />
              <span className="text-muted-foreground">Right here.</span>
            </h2>
          </div>
          <p
            className={cn(
              "max-w-lg text-lg leading-relaxed text-muted-foreground transition-all delay-200 duration-1000 lg:col-span-5 lg:pb-2",
              isVisible ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0",
            )}
          >
            A fictional December invoice with the same numbers as the demo account. Run the checks, open the evidence,
            draft the inquiry. Nothing here is real, and nothing is sent.
          </p>
        </div>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <fieldset className="inline-flex border border-foreground/15 p-0.5">
            <legend className="sr-only">Sample invoice</legend>
            {(
              [
                ["issues", "Invoice with issues"],
                ["clean", "Clean invoice"],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="relative cursor-pointer">
                <input
                  type="radio"
                  name="demo-scenario"
                  value={value}
                  checked={scenario === value}
                  onChange={() => chooseScenario(value)}
                  className="peer sr-only"
                />
                <span className="block px-4 py-2 text-sm text-muted-foreground transition-colors peer-checked:bg-foreground peer-checked:text-background peer-focus-visible:ring-2 peer-focus-visible:ring-foreground/60 hover:text-foreground peer-checked:hover:text-background">
                  {label}
                </span>
              </label>
            ))}
          </fieldset>

          <button
            type="button"
            onClick={run}
            disabled={running}
            className="group inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-6 text-sm font-medium text-background transition-all hover:bg-foreground/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
          >
            {running ? (
              <>
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Checking
              </>
            ) : finished ? (
              <>
                <RotateCcw className="size-4 transition-transform group-hover:-rotate-90" aria-hidden="true" />
                Run again
              </>
            ) : (
              <>
                <Play className="size-4" aria-hidden="true" />
                Run audit
              </>
            )}
          </button>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Invoice */}
          <div className="self-start border border-foreground/10 bg-foreground/[0.02] lg:sticky lg:top-24 lg:col-span-7">
            <div className="flex items-center justify-between gap-4 border-b border-foreground/10 px-5 py-4 sm:px-7">
              <span className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
                <FileText className="size-3.5" aria-hidden="true" />
                December 2026 invoice
              </span>
              <span className="font-mono text-xs text-muted-foreground">Example for illustration</span>
            </div>

            <ul className="relative" aria-label="Invoice lines">
              {running ? (
                <li
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 z-10 border-y border-[#eca8d6]/60 bg-[#eca8d6]/10 transition-transform duration-[400ms] ease-in-out motion-reduce:transition-none"
                  style={{ height: ROW_HEIGHT, transform: `translateY(${scanTop}px)` }}
                />
              ) : null}
              {lines.map((line, index) => {
                const checked = step !== null && index < step;
                const finding = checked ? line.finding : undefined;
                const isFlagged = Boolean(finding);
                const isSelected = finished && selected?.id === line.id;
                const rowClass = cn(
                  "grid h-full w-full grid-cols-[1fr_auto_5.5rem] items-center gap-3 border-l-2 border-l-transparent px-[calc(1.25rem-2px)] text-left sm:px-[calc(1.75rem-2px)]",
                  isFlagged && "border-l-[#eca8d6]",
                  isSelected && "bg-[#eca8d6]/[0.07]",
                );
                const cells = (
                  <>
                    <span className="min-w-0 truncate text-sm sm:text-base">{line.label}</span>
                    <span className="font-mono text-sm tabular-nums">{usd(line.amount)}</span>
                    <span className="flex items-center justify-end gap-1.5 font-mono text-xs">
                      {!checked ? (
                        <span className="text-muted-foreground/60">
                          {running && step === index ? "Checking" : "Queued"}
                        </span>
                      ) : isFlagged ? (
                        <>
                          <Flag className="size-3.5 text-[#eca8d6]" aria-hidden="true" />
                          <span>
                            <span className="sr-only">Flagged, </span>+{usd(finding?.excess ?? 0)}
                          </span>
                        </>
                      ) : (
                        <>
                          <Check className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          <span className="text-muted-foreground">OK</span>
                        </>
                      )}
                    </span>
                  </>
                );
                return (
                  <li key={line.id} className="h-14 border-t border-foreground/10 first:border-t-0">
                    {isFlagged && finished ? (
                      <button
                        type="button"
                        onClick={() => select(line.id)}
                        aria-pressed={isSelected}
                        className={cn(
                          rowClass,
                          "transition-colors hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.06] focus-visible:outline-none",
                        )}
                      >
                        {cells}
                      </button>
                    ) : (
                      <div className={rowClass}>{cells}</div>
                    )}
                  </li>
                );
              })}
            </ul>

            <dl className="space-y-2 border-t border-foreground/15 px-5 py-5 text-sm sm:px-7">
              <div className="flex items-baseline justify-between">
                <dt className="text-muted-foreground">Billed</dt>
                <dd className="font-mono tabular-nums">{usd(billed)}</dd>
              </div>
              {finished ? (
                <>
                  <div className="flex items-baseline justify-between">
                    <dt className="text-muted-foreground">What your lease and records support</dt>
                    <dd className="font-mono tabular-nums">{usd(expected)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-foreground/10 pt-2">
                    <dt className="font-medium">Difference</dt>
                    <dd className="font-mono text-lg tabular-nums">
                      {excess > 0 ? (
                        <>
                          +<CountUp key={scenario} target={excess} reduced={reduced} />
                        </>
                      ) : (
                        usd(0)
                      )}
                    </dd>
                  </div>
                </>
              ) : null}
            </dl>
          </div>

          {/* Results */}
          <div className="flex flex-col border border-foreground/10 lg:col-span-5">
            {step === null ? (
              <div className="flex flex-1 flex-col justify-center gap-4 p-7 sm:p-10">
                <span className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">Ready</span>
                <p className="text-balance font-display text-3xl leading-tight tracking-tight sm:text-4xl">
                  Press Run audit to check every line against the lease.
                </p>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  The checks are plain code, so the same invoice always gives the same answer. AI only explains and
                  drafts.
                </p>
              </div>
            ) : running ? (
              <div className="flex flex-1 flex-col justify-center gap-4 p-7 sm:p-10" aria-hidden="true">
                <span className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
                  Line {Math.min((step ?? 0) + 1, lines.length)} of {lines.length}
                </span>
                <p className="font-display text-3xl tracking-tight sm:text-4xl">
                  Checking {lines[Math.min(step ?? 0, lines.length - 1)].label.toLowerCase()}
                </p>
                <div className="h-px w-full bg-foreground/10">
                  <div
                    className="h-px bg-[#eca8d6] transition-[width] duration-300 motion-reduce:transition-none"
                    style={{ width: `${(((step ?? 0) + 1) / lines.length) * 100}%` }}
                  />
                </div>
              </div>
            ) : flagged.length === 0 ? (
              <div role="status" className="flex flex-1 flex-col gap-6 p-7 sm:p-10">
                <div>
                  <span className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">Result</span>
                  <p className="mt-3 text-balance font-display text-4xl leading-tight tracking-tight sm:text-5xl">
                    Nothing to dispute.
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                    All {lines.length} lines match your lease and records. That is a result too, and you know exactly
                    what was checked.
                  </p>
                </div>
                <ul className="space-y-3 border-t border-foreground/10 pt-6">
                  {CLEAN_CHECKS.map((check) => (
                    <li key={check} className="flex items-center gap-3 text-sm">
                      <Check className="size-4 shrink-0 text-[#0aac23]" aria-hidden="true" />
                      <span>{check}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="flex flex-1 flex-col">
                <div role="status" className="border-b border-foreground/10 p-7 sm:px-10 sm:py-8">
                  <span className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">Result</span>
                  <p className="mt-3 text-balance font-display text-4xl leading-tight tracking-tight sm:text-5xl">
                    {flagged.length} potential discrepancies
                  </p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {usd(excess)} billed above what your lease and records support. Select a line to see why.
                  </p>
                </div>

                <ul className="divide-y divide-foreground/10 border-b border-foreground/10" aria-label="Findings">
                  {flagged.map((line) => (
                    <li key={line.id}>
                      <button
                        type="button"
                        onClick={() => select(line.id)}
                        aria-pressed={selected?.id === line.id}
                        className={cn(
                          "flex w-full items-center justify-between gap-4 px-7 py-3.5 text-left text-sm transition-colors hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.06] focus-visible:outline-none sm:px-10",
                          selected?.id === line.id && "bg-[#eca8d6]/[0.07]",
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate">{line.finding.title}</span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {line.finding.confidence} confidence
                          </span>
                        </span>
                        <span className="font-mono tabular-nums">+{usd(line.finding.excess)}</span>
                      </button>
                    </li>
                  ))}
                </ul>

                {selected ? (
                  <div className="flex flex-1 flex-col gap-4 p-7 sm:px-10 sm:py-8">
                    <div>
                      <span className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
                        Evidence · {selected.finding.source}
                      </span>
                      <p className="mt-3 text-sm leading-relaxed">{selected.finding.detail}</p>
                      {selected.finding.quote ? (
                        <blockquote className="mt-3 border-l-2 border-foreground/25 pl-4 text-sm leading-relaxed text-muted-foreground">
                          {selected.finding.quote}
                        </blockquote>
                      ) : null}
                      <p className="mt-3 font-mono text-xs text-muted-foreground">Rule {selected.finding.rule}</p>
                    </div>

                    {typed === null ? (
                      <button
                        type="button"
                        onClick={() => setTyped(reduced ? draft.length : 0)}
                        className="group mt-auto inline-flex h-11 w-fit items-center gap-2 rounded-full border border-foreground/25 px-5 text-sm transition-colors hover:border-foreground hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/60"
                      >
                        Draft an inquiry
                        <ArrowUpRight
                          className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </button>
                    ) : (
                      <div className="mt-auto border border-foreground/15 bg-foreground/[0.03]">
                        <div className="border-b border-foreground/10 px-4 py-2.5 font-mono text-xs text-muted-foreground">
                          To manager@demo-property.example
                        </div>
                        <p className="sr-only">{draft}</p>
                        <p
                          aria-hidden="true"
                          className="min-h-40 whitespace-pre-wrap px-4 py-3 text-sm leading-relaxed text-foreground/85"
                        >
                          {draft.slice(0, typed)}
                          {typed < draft.length ? (
                            <span className="ml-px inline-block h-4 w-px translate-y-0.5 animate-pulse bg-foreground motion-reduce:animate-none" />
                          ) : null}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-foreground/10 px-4 py-3 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <Lock className="size-3.5" aria-hidden="true" />
                            Draft only. Nothing is sent unless you approve it.
                          </span>
                          <Link
                            href="/dashboard?fixture=issues"
                            className="inline-flex items-center gap-1 text-foreground underline-offset-4 hover:underline"
                          >
                            Open the full demo
                            <ArrowUpRight className="size-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
