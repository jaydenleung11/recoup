"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, FileText, Landmark, LockKeyhole, ReceiptText, Upload } from "lucide-react";
import { useDemo } from "@/components/app-shell";
import { useFixture } from "@/components/use-api";
import { api, formatMoney } from "@/lib/api";
import type { DocKind, ExtractedDocument } from "@/lib/contracts";

function DocumentPreview({ document: doc }: { document: ExtractedDocument }) {
  const { invoice, lease } = doc;
  return (
    <div className="stack border-t border-(--line) pt-5" aria-live="polite">
      <div className="cluster justify-between">
        <h3 className="font-medium wrap-anywhere">{doc.fileName}</h3>
        <span className="chip">{doc.confidence} confidence</span>
      </div>
      {invoice && (
        <dl>
          {invoice.lines.map((line) => (
            <div key={line.id} className="flex justify-between gap-2 border-b border-(--line) py-2 text-sm">
              <dt className="muted">{line.description}</dt>
              <dd>{formatMoney(line.amount)}</dd>
            </div>
          ))}
          <div className="cluster justify-between pt-4 text-(--pink)">
            <dt>Statement total</dt>
            <dd>{formatMoney(invoice.total)}</dd>
          </div>
        </dl>
      )}
      {lease && (
        <dl>
          <div className="cluster justify-between border-b border-(--line) py-3 text-sm">
            <dt className="muted">Lease term</dt>
            <dd>
              {lease.startDate} – {lease.endDate}
            </dd>
          </div>
          <div className="cluster justify-between border-b border-(--line) py-3 text-(--pink)">
            <dt>Base rent</dt>
            <dd>{formatMoney(lease.monthlyRent)}</dd>
          </div>
          {lease.fees.map((fee) => (
            <div key={fee.id} className="cluster justify-between py-2 text-sm">
              <dt className="muted">{fee.description}</dt>
              <dd>{formatMoney(fee.amount)}</dd>
            </div>
          ))}
        </dl>
      )}
      {doc.warnings.map((warning) => (
        <p className="text-sm muted" key={warning}>
          {warning}
        </p>
      ))}
    </div>
  );
}

function Bilt() {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText("pnpm bilt:sync");
      setCopied(true);
      setError(false);
    } catch {
      setError(true);
    }
  }
  return (
    <section className="stack panel">
      <div className="cluster justify-between">
        <Landmark size={25} className="text-(--pink)" />
        <span className="chip">Read-only</span>
      </div>
      <h2>Connect Bilt</h2>
      <p className="muted">
        Bilt sign-in runs on your laptop. The local connection lets you share a snapshot of your rent and payment
        history without sharing your password.
      </p>
      <details className="border-t border-(--line) pt-4">
        <summary className="text-(--pink)">How local sync works</summary>
        <p className="text-sm muted my-4">
          When the Bilt bridge is configured, run this command in your local Recoup project. Finish signing in through
          Bilt on localhost. This public demo cannot import a live account.
        </p>
        <div className="cluster justify-between rounded-xl bg-black/35 px-4 py-3">
          <code>pnpm bilt:sync</code>
          <button className="cluster text-sm" onClick={copy}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        {error && (
          <p role="status" className="text-sm muted">
            Select the command to copy it manually.
          </p>
        )}
      </details>
      <p className="flex items-start gap-2 muted text-sm">
        <LockKeyhole size={16} className="mt-0.5 shrink-0" />
        Live Bilt sync is unavailable in this build.
      </p>
    </section>
  );
}

export default function ConnectPage() {
  const demo = useDemo();
  const fixture = useFixture();
  const q = fixture ? "?fixture=" + fixture : "";
  const [kind, setKind] = useState<DocKind>("lease");
  const [file, setFile] = useState<File>();
  const [doc, setDoc] = useState<ExtractedDocument>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function extract(type: DocKind) {
    const pdf = demo ? new File(["%PDF"], "sample-" + type + ".pdf", { type: "application/pdf" }) : file;
    if (!pdf || (!pdf.type.includes("pdf") && !pdf.name.toLowerCase().endsWith(".pdf"))) {
      setError("Choose a PDF file to continue.");
      return;
    }
    setLoading(true);
    setError("");
    setDoc(undefined);
    setKind(type);
    try {
      setDoc(await api.extractDocument(pdf, type, demo ? "issues" : fixture));
    } catch {
      setError(
        demo
          ? "The sample is unavailable. Please try again."
          : "We couldn’t read this document. Check that PDF extraction is enabled and try again.",
      );
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <p className="eyebrow">Rent audit</p>
          <h1 className="page-title">Data sources</h1>
        </div>
        <Link href={"/dashboard" + q} className="btn secondary">
          View audit
        </Link>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[1.35fr_1fr]">
        <section className="panel stack">
          <div className="cluster justify-between">
            <FileText size={25} className="text-(--pink)" />
            <span className="chip">{demo ? "Sample PDFs" : "PDF"}</span>
          </div>
          <h2>Lease and statements</h2>
          {demo ? (
            <>
              <p className="muted">
                Preview the terms and charges from the sample audit with five findings. No personal documents are
                uploaded.
              </p>
              {fixture === "clean" && (
                <p className="text-sm text-(--pink)">These samples are separate from your clean audit.</p>
              )}
              <div className="cluster">
                <button
                  className="btn secondary"
                  disabled={loading}
                  aria-pressed={doc?.kind === "lease"}
                  onClick={() => extract("lease")}
                >
                  <FileText size={16} />
                  Sample lease
                </button>
                <button
                  className="btn secondary"
                  disabled={loading}
                  aria-pressed={doc?.kind === "invoice"}
                  onClick={() => extract("invoice")}
                >
                  <ReceiptText size={16} />
                  Sample invoice
                </button>
              </div>
            </>
          ) : (
            <>
              <label>
                Document type
                <select
                  className="field mt-2"
                  value={kind}
                  disabled={loading}
                  onChange={(e) => {
                    setKind(e.target.value as DocKind);
                    setDoc(undefined);
                  }}
                >
                  <option value="lease">Lease</option>
                  <option value="invoice">Invoice</option>
                  <option value="renewal">Renewal offer</option>
                </select>
              </label>
              <label>
                Choose a PDF
                <input
                  type="file"
                  className="field mt-2"
                  accept=".pdf,application/pdf"
                  disabled={loading}
                  onChange={(e) => {
                    setFile(e.target.files?.[0]);
                    setDoc(undefined);
                  }}
                />
              </label>
              <button className="btn w-fit" disabled={loading || !file} onClick={() => extract(kind)}>
                <Upload size={16} />
                Upload and review
              </button>
            </>
          )}
          {loading && <p role="status">Loading {kind}…</p>}
          {error && <p role="alert">{error}</p>}
          {doc && <DocumentPreview document={doc} />}
          {demo && (
            <Link href="/dashboard?fixture=issues" className="btn w-fit">
              Open sample audit
            </Link>
          )}
        </section>
        <Bilt />
      </div>
    </div>
  );
}
