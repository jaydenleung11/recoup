"use client";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { Mail, X, FileText, ReceiptText, RotateCcw, CheckCheck } from "lucide-react";
import { api, formatMoney } from "@/lib/api";
import type { Finding, Money } from "@/lib/contracts";
import { useApi, useFixture } from "./use-api";
import { InquiryPending } from "./inquiry-kit";

export const currency = (m: Money) => formatMoney(m).replace(/\.00$/, "");
export const dateLabel = (str: string, short = false) =>
  new Date(str + "-01T00:00Z").toLocaleString("en-US", {
    month: short ? "short" : "long",
    year: short ? undefined : "numeric",
    timeZone: "UTC",
  });

export function Overlay({
  children,
  close,
  label,
  onNavigate,
}: {
  onNavigate?: (delta: number) => void;
  children: ReactNode;
  close: () => void;
  label: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const box = dialog.current!;
    box.showModal();
    return () => box.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={close}
      onKeyDown={(e) => {
        if (!onNavigate || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          onNavigate(e.key === "ArrowRight" ? 1 : -1);
        }
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
      className="audit-dialog"
    >
      <div className="stack">
        <div className="flex justify-between items-center">
          <b>{label}</b>
          <button aria-label="Close" className="chip" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Evidence({
  finding,
  dismissed,
  toggle,
}: {
  finding: Finding;
  dismissed?: boolean;
  toggle?: () => void;
}) {
  const f = useFixture();
  const state = useApi((fix) => api.explainFinding(finding.id, fix), [finding.id]);
  return (
    <div className="stack">
      <div>
        <p className="eyebrow">
          {dateLabel(finding.period)} · {finding.confidence} confidence
        </p>
        <h2 className="text-3xl tracking-tight leading-tight">{finding.title}</h2>
        <div className="mt-4 cluster">
          <span className="text-2xl text-[var(--pink)]">{currency(finding.recoverable)}</span>
          <span className="muted">Flagged for review</span>
        </div>
      </div>
      {state.status === "ok" ? (
        <p>{state.data.explanation}</p>
      ) : (
        <InquiryPending error={state.status === "error" ? state.error : undefined} />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {finding.evidence.map((item, i) => (
          <article key={i} className="border border-[var(--line)] rounded-2xl p-4 bg-black/20">
            <p className="cluster text-[var(--pink)]">
              {item.invoiceId ? <ReceiptText size={17} /> : <FileText size={17} />}
              {item.label}
            </p>
            {item.leaseRef && (
              <p className="text-sm mt-2">
                {item.leaseRef.section} · p. {item.leaseRef.page}
              </p>
            )}
            <p className="muted mt-2">{item.leaseRef?.excerpt ? "“" + item.leaseRef.excerpt + "”" : item.note}</p>
            {(item.actual || item.expected) && (
              <p className="mt-3 text-xl">{currency((item.actual ?? item.expected)!)}</p>
            )}
          </article>
        ))}
      </div>
      <p className="muted text-sm">Review any amendments before contacting management.</p>
      <div className="cluster">
        <Link
          className="btn"
          href={"/inquiries/new?finding=" + encodeURIComponent(finding.id) + (f ? "&fixture=" + f : "")}
        >
          <Mail size={18} />
          Draft inquiry
        </Link>
        {toggle && (
          <button onClick={toggle} className="btn secondary">
            {dismissed ? (
              <>
                <RotateCcw size={17} />
                Restore
              </>
            ) : (
              <>
                <CheckCheck size={17} />
                Dismiss
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
