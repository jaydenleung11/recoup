"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { LockKeyhole, Sparkles } from "lucide-react";
import { useDemo } from "@/components/app-shell";
import { useApi, useFixture } from "@/components/use-api";
import { api, formatMoney } from "@/lib/api";
import type { Money } from "@/lib/contracts";
import "./reports.css";

export function price(money: Money) {
  return formatMoney(money).replace(/\.00$/, "");
}

export function useReportUrl() {
  const fixture = useFixture();
  return (path: string) => (fixture ? `${path}?fixture=${fixture}` : path);
}

export function ReportStatus({ error }: { error?: string }) {
  return (
    <div className="panel cluster" role={error ? "alert" : "status"}>
      {error ? (
        <>
          <span>{error}</span>
          <button className="btn secondary" onClick={() => location.reload()}>
            Try again
          </button>
        </>
      ) : (
        "Loading…"
      )}
    </div>
  );
}

export function Report({ title, children }: { title: string; children: ReactNode }) {
  const demo = useDemo();
  const url = useReportUrl();
  return (
    <section className="stack rp">
      <header className="page-head">
        <div>
          <p className="eyebrow">{demo ? "Premium preview" : "Recoup Premium"}</p>
          <h1 className="page-title">{title}</h1>
        </div>
        {demo && (
          <Link href={url("/upgrade")} className="btn secondary">
            <Sparkles size={16} /> Explore Premium
          </Link>
        )}
      </header>
      {demo ? children : <Membership>{children}</Membership>}
    </section>
  );
}

function Membership({ children }: { children: ReactNode }) {
  const state = useApi(api.entitlement);
  const url = useReportUrl();
  if (state.status !== "ok") return <ReportStatus error={state.status === "error" ? state.error : undefined} />;
  if (state.data.tier === "premium" && state.data.status === "active") return children;
  return (
    <div className="stack panel">
      <LockKeyhole size={24} />
      <h2>Available with Premium</h2>
      <p className="muted">Compare nearby rents and check your renewal terms for $4.99 a month.</p>
      <div>
        <Link className="btn" href={url("/upgrade")}>
          View plan
        </Link>
      </div>
    </div>
  );
}

export function RentBars({ rows }: { rows: { label: string; value: Money; highlight?: boolean }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value.cents));
  return (
    <dl className="rp-bars">
      {rows.map(({ label, value, highlight }) => (
        <div key={label} className={highlight ? "rp-accent" : ""}>
          <dt>{label}</dt>
          <dd>
            <b>{price(value)}</b>
            <i aria-hidden="true">
              <span style={{ width: (value.cents / max) * 100 + "%" }} />
            </i>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function CopySummary({ text }: { text: string }) {
  const [copied, setCopied] = useState<boolean>();
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <>
      <button className="btn secondary" onClick={copy}>
        {copied ? "Copied" : "Copy summary"}
      </button>
      {copied === false && (
        <textarea
          className="field"
          readOnly
          aria-label="Copy summary manually"
          rows={6}
          onFocus={(e) => e.currentTarget.select()}
          value={text}
        />
      )}
    </>
  );
}
