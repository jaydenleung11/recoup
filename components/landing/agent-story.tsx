"use client";

import { motion, useInView, useMotionValue, useTransform } from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  FileText,
  LockKeyhole,
  Mail,
  RotateCcw,
  ScanLine,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { formatPeriod, money } from "@/lib/ui";
import { usd } from "./audit-demo-data";
import { AgentSignal } from "./agent-signal";
import {
  due,
  evaluateExample,
  invoice,
  lateFee,
  leaseAmount,
  line,
  managerEmail,
  sample,
  source,
} from "./agent-simulation";
import { usePrefersReducedMotion } from "./use-reduced-motion";
import s from "./agent-story.module.css";

const chapters = [
  [
    "Scan",
    "Read the invoice.",
    "Follow two checks on December’s seven charges. Change the rent or payment date to test the agent.",
  ],
  [
    "Rent",
    "Check the rent.",
    "The agent finds the rent limit in Section 3.1. Slide the billed amount to see when it flags a difference.",
  ],
  [
    "Payment",
    "Verify the date.",
    "The invoice includes a late fee. Pick a payment date to see how the agent checks it against the grace period.",
  ],
  [
    "Draft",
    "Review the draft.",
    "Only flagged charges go into the note. Change the rent or date to see the draft update.",
  ],
] as const;

const maxRent = leaseAmount.cents + 30000;

export function AgentStory() {
  const root = useRef<HTMLElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const arrived = useInView(screen, { amount: 0.42 });
  const progress = useMotionValue(0);
  const reduced = usePrefersReducedMotion();
  const [step, setStep] = useState(0);
  const [example, setExample] = useState(sample);
  const result = evaluateExample(example);
  const [, , description] = chapters[step];
  const delta = example.rent - sample.rent;
  const tilt = useTransform(
    progress,
    [0, 0.08, 0.16, 0.29, 0.38, 0.5, 0.62, 0.72, 0.83, 0.95, 1],
    [0, 0, -6, 0, 0, 6, 0, 0, -5, 0, 0],
  );
  const rotate = useTransform(progress, [0, 1], [-6, 6]);
  const scrollBar = useTransform(progress, [0, 1], [0.035, 1]);

  useEffect(() => {
    const section = root.current;
    const viewport = screen.current;
    if (!section || !viewport || reduced) return;
    let frame = 0;
    let previous = -1;
    const measure = () => {
      frame = 0;
      const travel = section.offsetHeight - viewport.offsetHeight;
      if (travel <= 1) return;
      const position = Math.min(1, Math.max(0, -section.getBoundingClientRect().top / travel));
      progress.set(position);
      const current = Math.round(position * (chapters.length - 1));
      if (previous !== current) {
        previous = current;
        setStep(current);
      }
    };
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [progress, reduced]);

  function seek(index: number) {
    const section = root.current;
    const viewport = screen.current;
    if (!section || !viewport) return;
    const travel = section.offsetHeight - viewport.offsetHeight;
    const position = index / (chapters.length - 1);
    if (!reduced && travel > 1) {
      const top = window.scrollY + section.getBoundingClientRect().top + travel * position;
      window.scrollTo({ top, behavior: "instant" });
    }
    progress.set(position);
    setStep(index);
  }
  const changed = example.day !== sample.day || example.rent !== sample.rent;
  const flagged = step === 1 ? result.over : result.fee;
  const showDraft = Boolean(result.message);
  return (
    <section id="agent" ref={root} aria-label="How the agent works" className={s.track}>
      <div ref={screen} className={s.screen} data-arrived={arrived}>
        <div className={s.layout}>
          <div className={s.copy}>
            <div className={s.intro}>
              <div className={s.signal} aria-hidden>
                <AgentSignal progress={progress} />
              </div>
              <span>
                Agent simulation <b>0{step + 1} / 04</b>
              </span>
            </div>
            <div key={step} className={s.narrative} aria-live="polite" aria-atomic="true">
              <h2>
                {step === 3 && !showDraft ? "Both checks pass" : chapters[step][1].slice(0, -1)}
                <em>.</em>
              </h2>
              <p>
                {step === 3 && !showDraft
                  ? "Rent matches the lease and payment falls outside the grace period. Neither check needs a question."
                  : description}
              </p>
            </div>
            <div role="group" aria-label="Agent simulation steps" className={s.steps}>
              {chapters.map(([label], i) => (
                <button
                  key={label}
                  onClick={() => seek(i)}
                  aria-current={step === i ? "step" : undefined}
                  aria-controls="agent-view"
                >
                  {label}
                </button>
              ))}
              <div aria-hidden className={s.rail}>
                <motion.div style={{ scaleX: scrollBar }} />
              </div>
            </div>
          </div>
          <div id="agent-view" className={s.stage}>
            <motion.div aria-hidden className={s.underlay} style={{ rotate: reduced ? 0 : rotate }} />
            <motion.div className={s.stack} style={{ rotateY: reduced ? 0 : tilt }}>
              <div className={s.sheet} key={step}>
                <div className={s.head}>
                  {step === 0 ? <FileText /> : step === 1 ? <BookOpen /> : step === 2 ? <CalendarDays /> : <Mail />}
                  <span>{[invoice.source.doc, source.doc, "Payment records", "Draft preview"][step]}</span>
                  {changed ? (
                    <button aria-label="Reset simulation" onClick={() => setExample(sample)}>
                      <RotateCcw />
                      Reset
                    </button>
                  ) : (
                    <small>Sample</small>
                  )}
                </div>

                {step === 0 && (
                  <div className={s.statement}>
                    <div className={s.heading}>
                      <span>{formatPeriod(invoice.period)}</span>
                      <strong>{usd(money(invoice.total.cents + delta))}</strong>
                    </div>
                    <div className={s.items}>
                      {invoice.lines.map((item, i) => (
                        <div key={item.id} style={{ "--i": i } as CSSProperties} className={s.line}>
                          <span>{String(i + 1).padStart(2, "0")}</span>
                          <span>{item.description}</span>
                          <strong>{usd(item.id === line.id ? money(example.rent) : item.amount)}</strong>
                          <Check aria-hidden />
                        </div>
                      ))}
                      <div aria-hidden className={s.beam} />
                    </div>
                    <div className={s.foot}>
                      <ScanLine /> {invoice.lines.length} charges extracted
                    </div>
                  </div>
                )}

                {step === 1 && (
                  <div className={s.paper}>
                    <p className={s.label}>
                      Lease · {source.section} · p. {source.page}
                    </p>
                    <blockquote>“{source.excerpt}”</blockquote>
                    <div className={s.amounts}>
                      <div>
                        <small>Lease</small>
                        <strong>{usd(leaseAmount)}</strong>
                      </div>
                      <ChevronRight aria-hidden />
                      <div>
                        <small>Invoice</small>
                        <strong>{usd(money(example.rent))}</strong>
                      </div>
                    </div>
                    <label className={s.slider}>
                      <span>Billed rent</span>
                      <input
                        aria-label="Simulated billed rent"
                        type="range"
                        min={leaseAmount.cents / 100}
                        max={maxRent / 100}
                        step="25"
                        value={example.rent / 100}
                        aria-valuetext={usd(money(example.rent))}
                        style={
                          {
                            "--fill": ((example.rent - leaseAmount.cents) * 100) / (maxRent - leaseAmount.cents) + "%",
                          } as CSSProperties
                        }
                        onChange={(e) => setExample({ ...example, rent: e.currentTarget.valueAsNumber * 100 })}
                      />
                    </label>
                  </div>
                )}

                {step === 2 && (
                  <div className={s.paper}>
                    <p className={s.label}>
                      Lease · {lateFee.source.section} · p. {lateFee.source.page}
                    </p>
                    <blockquote>“{lateFee.source.excerpt}”</blockquote>
                    <div className={s.dateLabel}>
                      <span>Payment date</span>
                      <strong>Dec {example.day}, 2026</strong>
                    </div>
                    <div className={s.dates} role="group" aria-label="Simulated December payment date">
                      {Array.from({ length: 7 }, (_, i) => i + 1).map((day) => (
                        <button
                          key={day}
                          aria-pressed={example.day === day}
                          aria-label={`Paid December ${day}`}
                          onClick={() => setExample({ ...example, day })}
                        >
                          {day}
                        </button>
                      ))}
                      <div aria-hidden className={s.marker} style={{ left: `${((example.day - 1) * 100) / 7}%` }} />
                    </div>
                    <div className={s.grace}>
                      <span>Within grace period</span>
                      <span>Late</span>
                    </div>
                  </div>
                )}

                {(step === 1 || step === 2) && (
                  <div className={s.finding} role="status">
                    <span>
                      {step === 1
                        ? flagged.cents
                          ? "Rent above lease"
                          : "Rent matches"
                        : example.day <= due
                          ? "Late fee to review"
                          : "Fee fits lease terms"}
                    </span>
                    <strong key={flagged.cents}>
                      {flagged.cents ? (
                        "+" + usd(flagged)
                      ) : (
                        <>
                          <Check />
                          $0
                        </>
                      )}
                    </strong>
                  </div>
                )}

                {step === 3 &&
                  (showDraft ? (
                    <div className={s.mail}>
                      <div>
                        <span>To</span> {managerEmail}
                      </div>
                      <div>
                        <span>Subject</span> December charges
                      </div>
                      <p key={result.message}>{result.message}</p>
                      <footer>
                        <LockKeyhole /> Review only <strong>{usd(result.total)} to check</strong>
                      </footer>
                    </div>
                  ) : (
                    <div className={s.clear}>
                      <Check aria-hidden />
                      <strong>No draft needed.</strong>
                      <span>These two checks found no discrepancy.</span>
                      <button onClick={() => setExample(sample)}>
                        <RotateCcw />
                        Restore sample
                      </button>
                    </div>
                  ))}
              </div>
            </motion.div>
          </div>
          <div className={s.controls}>
            <button
              type="button"
              className={s.back}
              onClick={() => seek(step - 1)}
              disabled={!step}
              aria-label="Previous agent step"
            >
              <ArrowLeft />
            </button>
            {step < 3 ? (
              <button type="button" className={s.next} onClick={() => seek(step + 1)}>
                Next step <ArrowRight />
              </button>
            ) : (
              <button
                type="button"
                className={s.next}
                onClick={() => {
                  setExample(sample);
                  seek(0);
                }}
              >
                Start over <RotateCcw />
              </button>
            )}
            <span className={s.follow}>
              <ArrowDown />
              Scroll to follow
            </span>
            <a href="#demo">
              Try the full audit <ArrowDown />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
