"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Gamepad2, Check, RotateCcw, ScanLine, StepForward, BookOpen, ReceiptText } from "lucide-react";
import audit from "@/fixtures/demo.audit.json";
import { Overlay } from "@/components/evidence";
import { formatMoney } from "@/lib/api";
import { MotionNumber } from "@/components/motion-number";

const names = ["Base rent", "Amenity fee", "Late fee", "Admin fee", "Lease credits", "Water usage"];
const checks = audit.checked.map((check, i) => ({
  ...check,
  name: names[i],
  finding: audit.findings.find((item) => item.rule === check.rule),
}));
const bill = audit.months.at(-1)!;
const price = (m: { cents: number }) => formatMoney({ currency: "USD", cents: m.cents }).replace(/\.00$/, "");

export function AuditTour({ initial, close }: { initial: number; close: () => void }) {
  const [selected, select] = useState(initial);
  const [step, setStep] = useState(initial < 0 ? 0 : checks.length);
  const done = step === checks.length;
  const item = checks[selected];
  const finding = item?.finding;
  useEffect(() => {
    if (done) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const next = window.setTimeout(
      () => setStep((i) => (reduce.matches ? checks.length : i + 1)),
      reduce.matches ? 0 : 340,
    );
    return () => window.clearTimeout(next);
  }, [done, step]);
  function pick(i: number) {
    setStep(checks.length);
    select(i);
  }
  return (
    <Overlay label="December audit · Demo data" close={close}>
      <div className="tour">
        <div className="tour-intro" aria-live="polite">
          <div>
            <p className="eyebrow">{done ? "Flagged for review" : "Checking your bill"}</p>
            <h2>
              {done ? (
                <MotionNumber value={audit.totalPotential.cents} money />
              ) : (
                <>
                  {step} / {checks.length}
                </>
              )}
            </h2>
          </div>
          <div className="tour-math">
            <p>
              Expected <b>{price(bill.expected)}</b>
            </p>
            <p>
              Billed <b>{price(bill.actual)}</b>
            </p>
          </div>
        </div>
        <div className="scan-track">
          <div style={{ width: (step / checks.length) * 100 + "%" }} />
        </div>
        <div className="tour-body">
          <div className="tour-list">
            {checks.map(({ name, finding }, i) => (
              <button
                key={name}
                aria-pressed={selected === i}
                onClick={() => pick(i)}
                data-done={i < step}
                data-active={i === step}
              >
                {i >= step ? <ScanLine size={16} /> : finding ? <ReceiptText size={16} /> : <Check size={16} />}
                <span>{name}</span>
                <strong>{i >= step ? "···" : finding ? "+" + price(finding.recoverable) : "Clear"}</strong>
              </button>
            ))}
          </div>
          <div className="tour-note" aria-live="polite">
            {item ? (
              <div key={selected} className="tour-fade">
                <p className="eyebrow">{finding ? finding.confidence + " confidence" : "Check passed"}</p>
                <h3>{finding?.title ?? "No missing credits"}</h3>
                <p>
                  {finding?.evidence.at(-1)?.note ??
                    "All applicable lease concessions were included on this statement."}
                </p>
                {finding && (
                  <Link href={"/findings/" + finding.id + "?fixture=issues"}>
                    <BookOpen size={15} />
                    Review evidence
                  </Link>
                )}
              </div>
            ) : (
              <div key={done ? "done" : "scanning"} className="tour-fade">
                <div className="mini-receipt" data-done={done} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
                <h3>{done ? "Five charges to review" : "Comparing six items"}</h3>
                <p>
                  {done
                    ? "Select a charge to see why it was flagged. The amount shown is a potential difference, not a confirmed credit."
                    : "Checking the sample statement against lease terms and payment history."}
                </p>
              </div>
            )}
          </div>
        </div>
        <div className="tour-actions">
          {done ? (
            <button
              className="btn secondary"
              onClick={() => {
                select(-1);
                setStep(0);
              }}
            >
              <RotateCcw size={16} />
              Replay
            </button>
          ) : (
            <button className="btn secondary" onClick={() => pick(-1)}>
              <StepForward size={16} />
              Skip
            </button>
          )}
          <Link className="btn" href="/dashboard?fixture=issues">
            Open dashboard
          </Link>
        </div>
      </div>
    </Overlay>
  );
}

const points = [
  [42, 36, 0],
  [63, 20, 1],
  [80, 43, 2],
  [52, 58, 3],
  [70, 66, 5],
];
export function AuditPoints({
  open,
  playChallenge,
  chime,
}: {
  open: (i: number) => void;
  playChallenge: () => void;
  chime: (index: number) => void;
}) {
  const [focus, setFocus] = useState(-1);
  return (
    <div className="tree-points" role="group" aria-label="Explore five sample charges">
      {points.map(([x, y, i], index) => {
        const entry = checks[i];
        const amount = price(entry.finding!.recoverable);
        const active = focus === index;
        return (
          <button
            key={i}
            className="tree-point"
            data-active={active}
            data-side={x > 59 ? "left" : "right"}
            style={{ left: x + "%", top: y + "%", animationDelay: index * 0.1 + "s" }}
            onMouseEnter={() => {
              setFocus(index);
              chime(index);
            }}
            onMouseLeave={() => setFocus(-1)}
            onFocus={() => setFocus(index)}
            onBlur={() => setFocus(-1)}
            onClick={() => open(i)}
            aria-label={"Explore sample " + entry.name + " · " + amount}
          >
            <span className="tree-star">
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 0C13.8 9.1 14.9 10.2 24 12C14.9 13.8 13.8 14.9 12 24C10.2 14.9 9.1 13.8 0 12C9.1 10.2 10.2 9.1 12 0Z" />
              </svg>
            </span>
            <span className="tree-tip">
              {entry.name}
              <b>+{amount}</b>
            </span>
          </button>
        );
      })}
      <button className="explore-tree" onClick={playChallenge}>
        <Gamepad2 size={18} />
        Play · Find the $425
      </button>
    </div>
  );
}
