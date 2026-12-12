"use client";
import { useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  CalendarDays,
  ChevronRight,
  CheckCircle2,
  Flame,
  Mail,
  Share2,
  Download,
  Copy,
  PiggyBank,
  House,
  Layers,
  Clock,
  ReceiptText,
  Droplets,
  Tag,
  ScanLine,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { AuditResult, DashboardSummary, Finding } from "@/lib/contracts";
import { useApi, useFixture } from "@/components/use-api";
import { useDemo } from "@/components/app-shell";
import { InquiryPending, mergeDemoInquiries, isActiveInquiry } from "@/components/inquiry-kit";
import { currency, dateLabel, Overlay } from "@/components/evidence";
import { MotionNumber } from "@/components/motion-number";
import { Review } from "./review";
import "./overview.css";

const icons = {
  rent_mismatch: House,
  duplicate_charge: Layers,
  late_fee_on_time: Clock,
  unexplained_fee: ReceiptText,
  utility_anomaly: Droplets,
  missing_concession: Tag,
};
function shareImage(title: string, label: string, details: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 500, 1200, 0);
  gradient.addColorStop(0, "#0c090a");
  gradient.addColorStop(1, "#612e42");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1200, 630);
  for (let i = 0; i < 24; i++) {
    ctx.strokeStyle = "#ffabc53a";
    ctx.beginPath();
    ctx.arc(1150, 150, 80 + i * 17, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "white";
  ctx.font = "500 46px Geist";
  ctx.fillText("Recoup", 74, 102);
  ctx.font = "30px GeistMono";
  ctx.fillText(label, 74, 240);
  ctx.font = "italic 92px Newsreader";
  ctx.fillStyle = "#ffc0d0";
  ctx.fillText(title, 74, 384, 1080);
  ctx.font = "36px Geist";
  ctx.fillStyle = "white";
  ctx.fillText(details, 74, 523, 1080);
  const a = document.createElement("a");
  a.href = canvas.toDataURL();
  a.download = "recoup-audit.png";
  a.click();
}
function Trend({ summary, select }: { summary: DashboardSummary; select: (s: string) => void }) {
  const data = summary.trend.map((m) => ({
    name: dateLabel(m.period, true),
    period: m.period,
    actual: m.actual.cents,
    expected: m.expected.cents,
  }));
  const label = (cents: number) => currency({ cents, currency: "USD" });
  return (
    <div className="panel stack">
      <h2>Billing history</h2>
      <div className="cluster text-sm muted">
        <span className="key" />
        Expected <span className="key bg-[var(--pink)]" />
        Billed
      </div>
      <div style={{ height: 205, minWidth: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            onClick={(state) => {
              const m = data[Number(state.activeTooltipIndex)];
              if (m) select(m.period);
            }}
            style={{ cursor: "pointer" }}
            barGap={4}
          >
            <CartesianGrid vertical={false} stroke="#ffffff14" />
            <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "#b6b2b7", fontSize: 13 }} />
            <YAxis
              tickFormatter={label}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "#b6b2b7", fontSize: 12 }}
              width={55}
            />
            <Tooltip
              cursor={{ fill: "#ffffff08" }}
              contentStyle={{ background: "#160e12", borderColor: "#53464c", borderRadius: 12 }}
              formatter={(v) => label(Number(v))}
            />
            <Bar dataKey="expected" name="Expected" fill="#948390" radius={[5, 5, 0, 0]} maxBarSize={20} />
            <Bar dataKey="actual" name="Billed" fill="#ffc0d0" radius={[5, 5, 0, 0]} maxBarSize={20} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="muted text-sm">Select a month to see its breakdown.</p>
    </div>
  );
}

export default function Overview() {
  const demo = useDemo(),
    f = useFixture();
  const state = useApi(
    async (fix) => {
      const [audit, summary, threads] = await Promise.all([api.audit(fix), api.dashboard(fix), api.inquiries(fix)]);
      const active = demo ? mergeDemoInquiries(threads, fix).filter(isActiveInquiry).length : summary.activeInquiries;
      let dismissed: string[] = [];
      try {
        dismissed = JSON.parse(sessionStorage.getItem("recoup:dismissed:" + (fix ?? "issues")) || "[]");
      } catch {}
      return { audit, summary, active, dismissed };
    },
    [demo],
  );
  if (state.status !== "ok") return <InquiryPending error={state.status === "error" ? state.error : undefined} />;
  return <Report key={f} {...state.data} />;
}

function Report({
  audit,
  summary,
  active,
  dismissed,
}: {
  audit: AuditResult;
  summary: DashboardSummary;
  active: number;
  dismissed: string[];
}) {
  const f = useFixture(),
    demo = useDemo() || audit.source === "fixture";
  const [period, select] = useState(summary.currentMonth.period);
  const [finding, setFinding] = useState<Finding>();
  const [hidden, hide] = useState(dismissed);
  const [showHidden, setShowHidden] = useState(false);
  const [share, setShare] = useState(false);
  const [breakdown, setBreakdown] = useState(false);
  const month = audit.months.find((m) => m.period === period) ?? summary.currentMonth;
  const latest = month.period === summary.currentMonth.period;
  const all = audit.findings.filter((item) => item.period === period);
  const visible = all.filter((item) => showHidden || !hidden.includes(item.id));
  const hideCount = all.filter((item) => hidden.includes(item.id)).length;
  const total = latest ? summary.potentialOvercharges : month.discrepancy;
  const headline = total.cents > 0 ? currency(total) + " flagged for review" : "No excess charges";
  const label = dateLabel(period) + (demo ? " · DEMO DATA" : "");
  const details = latest
    ? "Rent Score " + summary.rentScore + "/100   ·   " + summary.streakMonths + " months checked in a row"
    : "Monthly rent check";
  const q = f ? "?fixture=" + f : "";
  function toggle(item: Finding) {
    const ids = hidden.includes(item.id) ? hidden.filter((i) => i !== item.id) : [...hidden, item.id];
    hide(ids);
    setFinding(undefined);
    try {
      sessionStorage.setItem("recoup:dismissed:" + (f ?? "issues"), JSON.stringify(ids));
    } catch {
      toast.info("Refreshing will clear dismissed charges.");
    }
  }
  return (
    <div className="stack overview">
      <header className="page-head">
        <div>
          <p className="eyebrow">Monthly audit</p>
          <h1 className="page-title">Rent overview</h1>
        </div>
        <div className="cluster">
          <select
            className="btn secondary"
            aria-label="Audit month"
            value={period}
            onChange={(e) => select(e.target.value)}
          >
            {[...audit.months].reverse().map((m) => (
              <option key={m.period} value={m.period}>
                {dateLabel(m.period)}
              </option>
            ))}
          </select>
          <button className="btn" onClick={() => setShare(true)}>
            <Share2 size={16} />
            Share
          </button>
        </div>
      </header>
      <div className="overview-grid">
        <div className="stack">
          <div className="panel audit-cover">
            <p className="cluster">
              <ScanLine size={20} /> {latest ? "Potential overcharges" : "Billing difference"}
            </p>
            <h2 className="amount">
              <MotionNumber money value={total.cents} />
            </h2>
            <p>{all.length ? all.length + " charges flagged for review" : "No charges flagged"}</p>
            <div className="bill-details">
              <div>
                <p>Expected</p>
                <strong>
                  <MotionNumber money value={month.expected.cents} />
                </strong>
              </div>
              <div>
                <p>Billed</p>
                <strong>
                  <MotionNumber money value={month.actual.cents} />
                </strong>
              </div>
              <button className="btn secondary" onClick={() => setBreakdown(true)}>
                Breakdown
              </button>
            </div>
          </div>
          <section className="panel month-result" key={period}>
            <div className="page-head">
              <h2>{all.length ? "Flagged charges" : "Clean bill of health"}</h2>
              {hideCount > 0 && (
                <button className="chip" onClick={() => setShowHidden(!showHidden)}>
                  {showHidden ? "Hide dismissed" : "Show dismissed (" + hideCount + ")"}
                </button>
              )}
            </div>
            {all.length ? (
              <>
                <p className="muted mb-4">Select a charge to review the evidence.</p>
                {visible.map((item) => {
                  const Icon = icons[item.kind];
                  return (
                    <button key={item.id} className="finding-row" onClick={() => setFinding(item)}>
                      <span className="finding-icon">
                        <Icon size={20} />
                      </span>
                      <span>
                        {item.title}
                        <small>{hidden.includes(item.id) ? "Dismissed" : item.confidence + " confidence"}</small>
                      </span>
                      <b>+{currency(item.recoverable)}</b>
                      <ChevronRight size={17} />
                    </button>
                  );
                })}
                {!visible.length && <p>All flagged charges have been dismissed.</p>}
                {hideCount > 0 && (
                  <p className="text-sm muted mt-3">Dismissed charges remain in the statement totals.</p>
                )}
              </>
            ) : (
              <>
                <p className="muted mb-4">Your bill matches the expected amount for {dateLabel(period)}.</p>
                {latest &&
                  audit.checked.map((item) => (
                    <p key={item.rule} className="cluster py-2">
                      <CheckCircle2 color="#a6e3c2" size={18} />
                      {item.label}
                    </p>
                  ))}
              </>
            )}
          </section>
          {demo && (
            <Link
              href={"/dashboard?fixture=" + (f === "clean" ? "issues" : "clean")}
              className="btn secondary self-start"
            >
              {f === "clean" ? "See a flagged bill" : "See a clean bill"}
            </Link>
          )}
        </div>
        <aside className="stack">
          <section className="panel stack">
            <div className="cluster justify-between">
              <div>
                <h2>Rent Score</h2>
                <p className="muted text-sm">{dateLabel(summary.currentMonth.period)}</p>
              </div>
              <div className="score" style={{ "--target": summary.rentScore + "%" } as React.CSSProperties}>
                <span className="score-value">
                  <MotionNumber value={summary.rentScore} />
                </span>
              </div>
            </div>
            <p className="cluster">
              <Flame color="var(--pink)" size={19} />
              {summary.streakMonths}-month check-in streak
            </p>
            <Link className="stat" href={"/inquiries" + q}>
              <PiggyBank size={19} />
              Confirmed savings <b>{currency(summary.confirmedSavings)}</b>
            </Link>
            <Link className="stat" href={"/inquiries" + q}>
              <Mail size={19} />
              Active inquiries <b>{active}</b>
            </Link>
          </section>
          <Trend summary={summary} select={select} />
          <section className="panel stack">
            <h2>Payment details</h2>
            <p className="stat">
              <House size={18} />
              Monthly rent <b>{currency(summary.monthlyRent)}</b>
            </p>
            {summary.nextPaymentDue && (
              <p className="stat">
                <CalendarDays size={18} />
                Next payment
                <b>
                  {new Date(summary.nextPaymentDue).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </b>
              </p>
            )}
            <p className="stat">
              Year to date <b>{currency(summary.totalHousingSpendYtd)}</b>
            </p>
          </section>
        </aside>
      </div>
      {finding && (
        <Review items={visible} initial={finding} toggle={toggle} hidden={hidden} close={() => setFinding(undefined)} />
      )}
      {share && (
        <Overlay label="Share your audit" close={() => setShare(false)}>
          <section className="audit-cover panel stack">
            <p className="eyebrow">{label}</p>
            <h2>{headline}</h2>
            <p>{details}</p>
          </section>
          <div className="cluster">
            <button className="btn" onClick={() => shareImage(headline, label, details)}>
              <Download size={17} />
              Save image
            </button>
            <button
              className="btn secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(["Recoup", label, headline, details].join("\n"));
                  toast.success("Summary copied");
                } catch {
                  toast.error("Clipboard unavailable. Select and copy the summary above.");
                }
              }}
            >
              <Copy size={17} />
              Copy summary
            </button>
          </div>
        </Overlay>
      )}
      {breakdown && (
        <Overlay label={dateLabel(period) + " breakdown"} close={() => setBreakdown(false)}>
          <div className="compare-bills">
            {(
              [
                ["Expected", month.expected],
                ["Billed", month.actual],
              ] as const
            ).map(([name, value]) => (
              <div key={name}>
                <p>
                  {name}
                  <b>
                    <MotionNumber money value={value.cents} />
                  </b>
                </p>
                <div>
                  <i
                    style={{ width: (value.cents / Math.max(month.expected.cents, month.actual.cents, 1)) * 100 + "%" }}
                  />
                </div>
              </div>
            ))}
          </div>
          {(
            [
              ["Base rent", month.rent],
              ["Recurring fees", month.fees],
              ["Expected utilities", month.utilities],
              ["Credits", month.concessions],

              ["Difference", month.discrepancy],
            ] as const
          ).map(([name, value]) => (
            <div className="stat" key={name}>
              {name}
              <b>{currency(value)}</b>
            </div>
          ))}
        </Overlay>
      )}
    </div>
  );
}
