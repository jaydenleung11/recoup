"use client";
import { useEffect, useRef, useState } from "react";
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
  const demo = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = demo.current!;
    const section = root.closest("section")!;
    const pin = root.parentElement!;
    const sheets = root.querySelectorAll<HTMLElement>(".paper-sheet");
    let frame = 0,
      idle = 0,
      last = -1,
      settled = -1;
    function sync() {
      frame = 0;
      if (getComputedStyle(pin).position !== "sticky") {
        last = settled = -1;
        window.clearTimeout(idle);
        root.removeAttribute("data-tracking");
        return;
      }
      const rect = section.getBoundingClientRect();
      const travel = Math.max(1, rect.height - pin.offsetHeight);
      const fraction = Math.max(0, Math.min(1, -rect.top / travel));
      if (fraction === last) return;
      const position = fraction * 2;
      const current = Math.round(position);
      if (Math.round(last * 2) !== current) show(current);
      last = fraction;
      root.dataset.tracking = "true";
      rail.current?.style.setProperty("--progress", String(fraction));
      root.style.setProperty("--phase", String(position));
      // Complete the turn when a wheel or swipe stops halfway. Never move the viewport.
      window.clearTimeout(idle);
      if (Math.abs(position - current) < 0.22 || settled !== current) settled = -1;
      if (settled === current) return;
      draw(position);
      if (Math.abs(position - current) >= 0.22) {
        idle = window.setTimeout(() => {
          settled = current;
          draw(current);
        }, 135);
      }
    }
    function draw(position: number) {
      sheets.forEach((sheet, i) => {
        const distance = Math.max(-1, Math.min(1, i - position));
        // Each sheet rests flat before it peels up to expose the next one.
        const t = Math.min(1, Math.max(0, (Math.abs(distance) - 0.22) / 0.56));
        const ease = t * t * (3 - 2 * t);
        sheet.style.setProperty("--lift", String(distance < 0 ? ease : 0));
        sheet.style.setProperty("--behind", String(distance > 0 ? ease : 0));
      });
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(sync);
    }
    const resize = new ResizeObserver(queue);
    resize.observe(section);
    resize.observe(pin);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    motion.addEventListener("change", queue);
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    sync();
    return () => {
      window.clearTimeout(idle);
      resize.disconnect();
      motion.removeEventListener("change", queue);
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, []);
  function jump(i: number) {
    const root = demo.current!;
    const section = root.closest("section")!;
    const pin = root.parentElement!;
    if (getComputedStyle(pin).position !== "sticky") {
      show(i);
      return;
    }
    const box = section.getBoundingClientRect();
    window.scrollTo({ top: scrollY + box.top + ((box.height - pin.offsetHeight) * i) / 2, behavior: "smooth" });
  }
  const base = audit.findings[0];
  const line = base.evidence.at(-1)!;
  return (
    <div className="paper-demo" ref={demo}>
      <div className="paper-steps">
        {steps.map(([Icon, title, note], i) => (
          <div key={title} data-current={step === i}>
            <button onClick={() => jump(i)} aria-expanded={step === i} aria-controls={"proof-" + i}>
              <Icon size={23} />
              <span className="step-full">{title}</span>
              <span className="step-short">{["Lease", "Bill", "Draft"][i]}</span>
              <span className="step-indicator">{i === step ? "−" : "+"}</span>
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
        {[0, 1, 2].map((index) => (
          <div
            className="paper-sheet"
            key={index}
            style={{ zIndex: 3 - index }}
            inert={index !== step}
            aria-hidden={index !== step}
          >
            {index === 0 ? (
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
            ) : index === 1 ? (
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
        ))}
        <div className="paper-count" aria-live="polite">
          {step + 1} / 3
        </div>
        <button className="paper-next" onClick={() => jump((step + 1) % 3)}>
          {step === 0 ? "Check statement" : step === 1 ? "See draft" : "Start over"}
        </button>
      </div>
      <div className="paper-rail" ref={rail} aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
