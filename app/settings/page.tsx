"use client";

import { Appearance } from "@/components/appearance";
import Link from "next/link";
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { useFixture } from "@/components/use-api";
import { useDemo } from "@/components/app-shell";

export default function SettingsPage() {
  const demo = useDemo();
  const fixture = useFixture();
  const q = fixture ? "?fixture=" + fixture : "";
  const [confirm, setConfirm] = useState(false);

  function reset() {
    try {
      for (const mode of ["issues", "clean"]) {
        sessionStorage.removeItem("recoup:inquiries:" + mode);
        sessionStorage.removeItem("recoup:dismissed:" + mode);
      }
    } catch {
      // In private mode a reload still clears the in-memory session.
    }
    // Discard the in-memory thread cache as well as this tab’s saved edits.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- client routing retains module caches.
    window.location.assign("/dashboard" + q);
  }

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <p className="eyebrow">Workspace</p>
          <h1 className="page-title">Settings</h1>
        </div>
      </header>
      <Appearance />
      {demo && (
        <section className="panel stack">
          <h2>Sample audits</h2>
          <p className="muted">
            Explore a December statement with flagged charges or see what a clean check looks like.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {(["issues", "clean"] as const).map((mode) => {
              const current = (fixture ?? "issues") === mode;
              return (
                <Link
                  href={"/dashboard?fixture=" + mode}
                  key={mode}
                  className={
                    "stack rounded-2xl border p-5 transition-colors hover:border-(--pink) " +
                    (current ? "border-(--pink) bg-[#ffc0d00a]" : "border-(--line)")
                  }
                >
                  <div className="cluster justify-between">
                    <span className="text-lg font-medium">{mode === "issues" ? "Five findings" : "Clean audit"}</span>
                    {current && <span className="chip">Current</span>}
                  </div>
                  <p className="muted text-sm">
                    {mode === "issues" ? "Review $425 in potential overcharges." : "All six checks passed."}
                  </p>
                  <span className="cluster text-(--pink)">Open audit</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}
      <section className="panel stack">
        <h2>Account</h2>
        <div className="cluster justify-between">
          <p className="muted">Lease, statements and Bilt connection</p>
          <Link className="btn secondary" href={"/connect" + q}>
            Data sources
          </Link>
        </div>
        <div className="cluster justify-between border-t border-(--line) pt-4">
          <p className="muted">Compare Free and Premium</p>
          <Link className="btn secondary" href={"/upgrade" + q}>
            View plans
          </Link>
        </div>
      </section>
      {demo && (
        <section className="stack panel">
          <h2>Demo session</h2>
          <p className="muted">
            Resetting clears your inquiry edits and restores dismissed findings for both sample audits in this tab.
          </p>
          {confirm ? (
            <div className="cluster">
              <button className="btn" onClick={reset}>
                Confirm reset
              </button>
              <button className="btn secondary" onClick={() => setConfirm(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button className="btn secondary w-fit" onClick={() => setConfirm(true)}>
              <RotateCcw size={16} /> Reset demo
            </button>
          )}
        </section>
      )}
    </div>
  );
}
