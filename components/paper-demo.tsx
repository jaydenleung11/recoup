"use client";
import { useState } from "react";
import Link from "next/link";
import { Check, FileText, Mail, MessageSquareText, ScanSearch, ReceiptText } from "lucide-react";
import audit from "@/fixtures/demo.audit.json";
import { MotionNumber } from "./motion-number";
import "./paper-demo.css";

const steps = [
  [
    FileText,
    "Start with your lease",
    "Review the rent, recurring fees and credits in your lease. Here, Section 3.1 sets the monthly rent at $2,500.",
  ],
  [
    ScanSearch,
    "Compare each charge",
    "Check the statement against the lease. The December rent line alone is $100 higher than the agreed amount.",
  ],
  [
    MessageSquareText,
    "Ask for clarification",
    "Start with the numbers, adjust the wording and approve your draft. You choose whether to send it.",
  ],
] as const;

export function PaperDemo() {
  const [step, show] = useState(0);
  const base = audit.findings[0];
  const line = base.evidence.at(-1)!;
  return (
    <div className="paper-demo">
      <div className="paper-steps">
        {steps.map(([Icon, title, note], i) => (
          <div key={title} data-current={step === i}>
            <button onClick={() => show(i)} aria-expanded={step === i} aria-controls={"proof-" + i}>
              <Icon size={23} />
              {title}
              <span>{i === step ? "−" : "+"}</span>
            </button>
            <div className="paper-copy" id={"proof-" + i} aria-hidden={step !== i}>
              <div>
                <p>{note}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="paper-stage" data-step={step}>
        <span className="paper-tag">Demo data</span>
        <div className="paper-back" />
        <div className="paper-sheet" key={step} aria-live="polite">
          {step === 0 ? (
            <>
              <h3>
                <FileText />
                Lease agreement
              </h3>
              <small>Section 3.1 · Base rent</small>
              <p>
                Monthly base rent shall be <mark>$2,500</mark> through December 2026.
              </p>
              <i />
              <i />
              <i />
              <b className="paper-stamp">
                <Check size={15} /> Rent verified
              </b>
            </>
          ) : step === 1 ? (
            <>
              <h3>
                <ReceiptText />
                December statement
              </h3>
              <div>
                Lease rent
                <b>
                  <MotionNumber value={line.expected!.cents} money />
                </b>
              </div>
              <div>
                Billed rent
                <b>
                  <MotionNumber value={line.actual!.cents} money />
                </b>
              </div>
              <div className="paper-flag">
                Difference
                <b>
                  +<MotionNumber value={base.recoverable.cents} money />
                </b>
              </div>
              <Link href={"/findings/" + base.id + "?fixture=issues"}>See the evidence</Link>
            </>
          ) : (
            <>
              <h3>
                <Mail />
                Inquiry draft
              </h3>
              <small>To property management</small>
              <p>Could you check my December rent? My lease says $2,500 and the bill shows $2,600.</p>
              <Link href={"/inquiries/new?finding=" + base.id + "&fixture=issues"}>Edit the full draft</Link>
            </>
          )}
        </div>
        <button className="paper-next" onClick={() => show((step + 1) % 3)}>
          {step === 0 ? "Check statement" : step === 1 ? "See draft" : "Start over"}
        </button>
      </div>
    </div>
  );
}
