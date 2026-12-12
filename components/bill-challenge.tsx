"use client";
import { useState } from "react";
import Link from "next/link";
import { Check, Lightbulb, RotateCcw, Trophy, Circle } from "lucide-react";
import sample from "@/fixtures/extract.invoice.json";
import audit from "@/fixtures/demo.audit.json";
import { Overlay } from "./evidence";
import { MotionNumber } from "./motion-number";
import { formatMoney } from "@/lib/api";
import "./bill-challenge.css";

const rows = sample.invoice.lines.map((line) => ({
  ...line,
  finding: audit.findings.find((f) => f.evidence.at(-1)?.lineId === line.id),
}));
const hints = [
  "Base rent in the lease is $2,500.",
  "There should be just one $50 amenity fee.",
  "Rent was paid on the first day of the month.",
  "The lease lists amenity and pet fees only.",
  "Water usually costs around $100.",
];
const price = (amount: { cents: number }) => formatMoney({ cents: amount.cents, currency: "USD" }).replace(/\.00$/, "");
export function BillChallenge({ close }: { close: () => void }) {
  const [found, mark] = useState<string[]>([]);
  const [message, explain] = useState("Choose a line to check it against the lease and payment history.");
  const [last, setLast] = useState("");
  const total = audit.findings.reduce((sum, item) => (found.includes(item.id) ? sum + item.recoverable.cents : sum), 0);
  const won = found.length === audit.findings.length;
  function pick(row: (typeof rows)[number]) {
    const f = row.finding;
    setLast(row.id);
    if (!f) {
      explain(
        row.category === "fee" && row.description === "Pet rent"
          ? "The lease allows $25 for a pet. This charge matches."
          : "The first amenity fee is in the lease. Is there another one?",
      );
      return;
    }
    if (!found.includes(f.id)) mark([...found, f.id]);
    explain(f.evidence.at(-1)!.note);
  }
  return (
    <Overlay label="Find the $425 · Demo data" close={close}>
      {won ? (
        <div className="challenge-win stack">
          <div className="celebration" aria-hidden="true">
            {Array.from({ length: 44 }, (_, i) => (
              <i
                key={i}
                style={
                  {
                    "--angle": i * 137.5 + "deg",
                    "--reach": 52 + (i % 8) * 17 + "px",
                    animationDelay: (i % 4) * 0.08 + "s",
                  } as React.CSSProperties
                }
              />
            ))}
            <Trophy size={42} />
          </div>
          <h2>You found all five.</h2>
          <p>
            <MotionNumber value={total} money /> flagged for review
          </p>
          <p className="muted">
            The bill is {price(audit.totalPotential)} above expectations. Check each item before asking for a credit.
          </p>
          <div className="cluster justify-center">
            <button
              className="btn secondary"
              onClick={() => {
                mark([]);
                explain("Choose a line to check it.");
                setLast("");
              }}
            >
              <RotateCcw size={16} />
              Play again
            </button>
            <Link className="btn" href="/dashboard?fixture=issues">
              See evidence
            </Link>
          </div>
        </div>
      ) : (
        <div className="challenge">
          <div className="challenge-head">
            <div>
              <h2>Spot the five flags</h2>
              <p className="muted">{found.length} of 5 found</p>
            </div>
            <b>
              <MotionNumber money value={total} />
            </b>
          </div>
          <div className="challenge-meter">
            {audit.findings.map((f) => (
              <i key={f.id} data-filled={found.includes(f.id)} />
            ))}
          </div>
          <div className="challenge-ticket">
            <div>
              <span>December statement</span>
              <span>{price(sample.invoice.total)}</span>
            </div>
            {rows.map((row) => {
              const hit = row.finding && found.includes(row.finding.id);
              return (
                <button key={row.id} data-last={last === row.id} aria-pressed={!!hit} onClick={() => pick(row)}>
                  {hit ? <Check size={17} /> : <Circle size={15} />}
                  <span>{row.description}</span>
                  {hit && <strong>+{price(row.finding!.recoverable)}</strong>}
                  <b>{price(row.amount)}</b>
                </button>
              );
            })}
          </div>
          <div className="challenge-feedback">
            <p key={message} aria-live="polite">
              {message}
            </p>
            <button
              className="btn secondary"
              onClick={() => explain(hints[audit.findings.findIndex((f) => !found.includes(f.id))])}
            >
              <Lightbulb size={16} />
              Hint
            </button>
          </div>
        </div>
      )}
    </Overlay>
  );
}
