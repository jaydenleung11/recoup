"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Sparkles } from "lucide-react";
import { useDemo } from "@/components/app-shell";
import { useApi, useFixture } from "@/components/use-api";
import { api } from "@/lib/api";
import { ReportStatus, useReportUrl } from "./report";

export default function UpgradePage() {
  const demo = useDemo();
  const fixture = useFixture();
  const url = useReportUrl();
  const entitlement = useApi(api.entitlement);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(false);
  const [error, setError] = useState(false);

  if (entitlement.status !== "ok")
    return <ReportStatus error={entitlement.status === "error" ? entitlement.error : undefined} />;
  const premium = entitlement.data.tier === "premium" && entitlement.data.status === "active";
  const preview = demo;

  async function checkout() {
    setBusy(true);
    setError(false);
    try {
      const checkout = await api.checkout(fixture);
      const target = new URL(checkout.purchaseUrl);
      if (
        checkout.environment !== "sandbox" ||
        target.protocol !== "https:" ||
        !(target.hostname === "whop.com" || target.hostname.endsWith(".whop.com"))
      ) {
        setDetail(true);
        return;
      }
      window.location.assign(target.href);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rp stack">
      <header className="page-head">
        <div>
          <p className="eyebrow">Membership</p>
          <h1 className="page-title">Recoup Premium</h1>
        </div>
        <span className="chip">TEST MODE</span>
      </header>
      <div className="panel stack rp-plans">
        <div className="rp-plan stack">
          <div className="cluster">
            <h2>Free</h2>
            {!premium && <span className="chip">Current plan</span>}
          </div>
          <p>
            <span className="rp-figure">$0</span> <span className="muted">/ month</span>
          </p>
          <ul>
            {["Check your monthly statement", "Review evidence for each charge", "Draft and track inquiries"].map(
              (feature) => (
                <li className="cluster" key={feature}>
                  <Check size={16} />
                  {feature}
                </li>
              ),
            )}
          </ul>
          <div>
            <Link className="btn secondary" href={url("/dashboard")}>
              Go to dashboard
            </Link>
          </div>
        </div>
        <div className="rp-plan stack">
          <div className="cluster">
            <Sparkles size={21} />
            <h2>Premium</h2>
            {premium && <span className="chip">Current plan</span>}
          </div>
          <p>
            <span className="rp-figure">$4.99</span> <span className="muted">/ month</span>
          </p>
          <ul>
            {["Everything in Free", "Monthly monitoring", "Local rent comparisons", "Renewal breakdowns"].map(
              (feature) => (
                <li className="cluster" key={feature}>
                  <Check size={16} />
                  {feature}
                </li>
              ),
            )}
          </ul>
          <div>
            {premium ? (
              <Link className="btn" href={url("/market")}>
                View market report
              </Link>
            ) : (
              <button
                className="btn"
                onClick={() => (preview ? setDetail(!detail) : checkout())}
                aria-expanded={detail}
                disabled={busy}
              >
                {preview ? (detail ? "Hide preview" : "Preview Premium") : busy ? "Opening…" : "Open Whop sandbox"}
              </button>
            )}
          </div>
        </div>
      </div>
      {detail && (
        <div className="stack panel" role="status">
          <h2>{preview ? "Explore Premium with sample data" : "Checkout unavailable"}</h2>
          <p className="muted">
            {preview
              ? "Try both reports before subscribing. Monitoring and payments are off in this demo."
              : "Whop sandbox checkout is unavailable. Your plan hasn’t changed."}
          </p>
          {preview && (
            <div className="cluster">
              <Link className="btn" href={url("/market")}>
                Market report
              </Link>
              <Link className="btn secondary" href={url("/renewal")}>
                Renewal comparison
              </Link>
            </div>
          )}
        </div>
      )}
      {error && <p role="alert">We couldn’t open checkout. Please try again.</p>}
      <p className="muted text-sm">
        {preview
          ? "No payment details needed. Previewing Premium won’t change your plan."
          : "Whop sandbox checkout uses test payments only."}
      </p>
    </section>
  );
}
