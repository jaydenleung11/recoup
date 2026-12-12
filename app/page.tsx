"use client";

import Link from "next/link";
import { useState, useRef } from "react";
import { Brand } from "@/components/app-shell";
import {
  CircleCheck,
  FileCheck2,
  Layers2,
  ScanLine,
  Pause,
  Play,
  Menu,
  X,
  LockKeyhole,
  Plus,
  MessageSquareText,
  FileText,
  ScanSearch,
  Landmark,
  ReceiptText,
} from "lucide-react";
import audit from "@/fixtures/demo.audit.json";
import clean from "@/fixtures/clean.audit.json";
import { formatMoney } from "@/lib/api";
import { AuditTour, AuditPoints } from "@/components/demo-tour";
import { MotionNumber } from "@/components/motion-number";
import "./compute.css";

const demo = "/dashboard?fixture=issues";
const steps = [
  [
    FileText,
    "Start with your lease",
    "Recoup reads the rent, recurring fees, discounts and grace period in your lease.",
  ],
  [
    ScanSearch,
    "Compare each charge",
    "Six checks compare the bill with those terms and your payment history. Open any flag to inspect the numbers.",
  ],
  [
    MessageSquareText,
    "Ask for clarification",
    "Turn a finding into a draft for your property manager. Edit the message, send it yourself and track the response.",
  ],
] as const;
const questions = [
  [
    "What does Recoup check?",
    "Recoup checks for changes to base rent, duplicate charges, late fees on timely payments, unexplained fees, missing credits and unusually high utilities.",
  ],
  [
    "Does a flagged charge mean I’m owed money?",
    "A flag means a charge deserves a closer look. A new lease amendment or a change in water usage could explain it. Only confirmed credits count toward savings.",
  ],
  [
    "Can Recoup change my rent or contact my landlord?",
    "Recoup has no control over your payments. The demo prepares a message for you to review and copy. You choose whether to send it from your own email app.",
  ],
  [
    "Can I try it without a Bilt account?",
    "Yes. Run the demo audit with a sample lease, invoice and payment history. No account, personal documents or payment details are required.",
  ],
];
const money = (amount: { cents: number; currency: string }) =>
  formatMoney({ cents: amount.cents, currency: "USD" }).replace(/\.00$/, "");
function Bloom({ open }: { open: (i: number) => void }) {
  const art = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  return (
    <div
      className="bloom"
      ref={art}
      data-paused={paused}
      onPointerMove={(event) => {
        if (paused || event.pointerType !== "mouse") return;
        const rect = event.currentTarget.getBoundingClientRect();
        art.current?.style.setProperty("--glow-x", event.clientX - rect.x + "px");
        art.current?.style.setProperty("--glow-y", event.clientY - rect.y + "px");
        art.current?.style.setProperty("--wind", ((event.clientX - rect.x) / rect.width - 0.5) * 65 + "px");
      }}
    >
      <div className="petals" aria-hidden="true">
        {Array.from({ length: 50 }, (_, i) => (
          <i
            key={i}
            style={{
              left: ((i * 37) % 96) + 2 + "%",
              top: ((i * 27) % 67) + 7 + "%",
              animationDelay: -((i * 3.29) % 10) + "s",
              animationDuration: 8 + (i % 6) + "s",
            }}
          />
        ))}
      </div>
      <AuditPoints open={open} />
      <button
        className="motion-control"
        onClick={() => setPaused(!paused)}
        aria-label={paused ? "Play animation" : "Pause animation"}
      >
        {paused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
      </button>
    </div>
  );
}
function Sample() {
  const [isClean, setClean] = useState(false);
  const report = isClean ? clean : audit,
    month = report.months.at(-1)!;
  return (
    <section id="sample" className="section">
      <div className="page-head">
        <div>
          <p className="eyebrow">Sample audit · Demo data</p>
          <h2>One bill, line by line.</h2>
        </div>
        <div className="seg">
          {["Flagged bill", "Clean bill"].map((l, i) => (
            <button key={l} aria-pressed={isClean === !!i} onClick={() => setClean(!!i)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="sample-grid">
        <div className="statement">
          <div className="cluster">
            <ReceiptText aria-hidden="true" /> December 2026
          </div>
          <div>
            <span>Expected charges</span>
            {money(month.expected)}
          </div>
          <div>
            <span>Amount billed</span>
            {money(month.actual)}
          </div>
          <div className="potential">
            <span>Flagged for review</span>
            <MotionNumber value={report.totalPotential.cents} money />
          </div>
          <Link className="btn" href={isClean ? "/dashboard?fixture=clean" : demo}>
            <FileCheck2 size={18} />
            Open full audit
          </Link>
        </div>
        <div className="lines" key={report.status}>
          {isClean ? (
            <>
              <h3>Clean bill of health</h3>
              {report.checked.map((item) => (
                <p key={item.rule} className="cluster">
                  <CircleCheck size={18} color="#a6e3c2" />
                  {item.label}
                </p>
              ))}
            </>
          ) : (
            report.findings.map((finding, i) => (
              <details key={finding.id} name="lines" open={i === 0}>
                <summary>
                  <span>
                    {
                      [
                        "Rent above lease",
                        "Duplicate amenity fee",
                        "Late fee on an on-time payment",
                        "Unlisted admin fee",
                        "Higher water usage",
                      ][i]
                    }
                  </span>
                  <strong>+{money(finding.recoverable)}</strong>
                  <Plus size={18} />
                </summary>
                <p>{finding.evidence.at(-1)?.note}</p>
                <Link href={"/findings/" + finding.id + "?fixture=issues"}>Review evidence</Link>
              </details>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
export default function Home() {
  const [tour, setTour] = useState<number>();
  const [menu, setMenu] = useState(false);
  return (
    <div className="recoup-home">
      <div className="intro">
        <header className="homebar">
          <Brand />
          <nav data-open={menu} aria-label="Main">
            {[
              ["#how", "How it works"],
              ["#sample", "Sample audit"],
              ["#pricing", "Pricing"],
              ["#faq", "FAQ"],
            ].map(([a, t]) => (
              <a key={a} href={a} onClick={() => setMenu(false)}>
                {t}
              </a>
            ))}
          </nav>
          <Link className="btn secondary" href={demo}>
            Open app
          </Link>
          <button className="appmenu" aria-label="Toggle menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            {menu ? <X /> : <Menu />}
          </button>
        </header>
        <section className="hero">
          <div className="hero-copy">
            <div className="kicker">
              <span />
              Automated rent audits
            </div>
            <h1>
              Your rent,
              <br />
              <em>double-checked.</em>
            </h1>
            <p>
              Recoup compares your rent bill with your lease, flags potential overcharges, and drafts a message to your
              property manager.
            </p>
            <div className="cluster">
              <button className="btn" onClick={() => setTour(-1)}>
                <ScanLine size={20} />
                Run demo audit
              </button>
              <Link className="btn secondary" href="/connect">
                <Landmark size={18} />
                Connect Bilt
              </Link>
            </div>
            <div className="trust">
              <LockKeyhole size={14} />
              Read-only access. You decide what gets sent.
            </div>
          </div>
          <Bloom open={setTour} />
        </section>
      </div>
      <section className="section" id="how">
        <p className="eyebrow">How it works</p>
        <h2>
          Paying rent is automated.
          <br />
          <em>Checking it should be too.</em>
        </h2>
        <div className="howgrid">
          {steps.map(([Icon, title, body]) => (
            <div key={title}>
              <Icon size={28} strokeWidth={1.5} />
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
      </section>
      <Sample />
      <section id="pricing" className="section">
        <p className="eyebrow">Pricing</p>
        <h2>Start with a free audit.</h2>
        <div className="pricegrid">
          {[
            ["Free", "$0", "Bill checks, evidence, inquiry drafts and tracking.", "Run demo audit", demo],
            [
              "Premium",
              "$4.99",
              "All free features, monthly monitoring, market comparisons and renewal analysis.",
              "Explore Premium",
              "/upgrade",
            ],
          ].map(([title, price, body, label, url], i) => (
            <div key={title} className="panel stack">
              <h3>{title}</h3>
              <p>
                <b>{price}</b>
                {i === 1 && " / month"}
              </p>
              <p>{body}</p>
              {i === 1 ? (
                <Link href={url} className="btn">
                  {label}
                </Link>
              ) : (
                <button className="btn secondary" onClick={() => setTour(-1)}>
                  {label}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
      <section className="section" id="faq">
        <h2>Common questions</h2>
        <div className="lines">
          {questions.map(([q, a]) => (
            <details key={q}>
              <summary>
                <span>{q}</span>
                <Plus size={21} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      {tour !== undefined && <AuditTour initial={tour} close={() => setTour(undefined)} />}
      <footer>
        <Brand />
        <Link href="/connect" className="cluster">
          <Layers2 size={17} />
          Data sources
        </Link>
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0 });
          }}
        >
          Back to top
        </a>
      </footer>
    </div>
  );
}
