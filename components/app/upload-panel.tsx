"use client";
// Upload a lease, invoice or renewal offer and review exactly what was read from it.
import { FileTextIcon, TriangleAlertIcon, UploadIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { ConfidenceBadge } from "@/components/app/badges";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFixture } from "@/components/use-api";
import { api } from "@/lib/api";
import type { DocKind, ExtractedDocument, Invoice, LeaseTerms } from "@/lib/contracts";
import { fmt, formatDate, formatPeriod } from "@/lib/ui";
import { cn } from "@/lib/utils";

const KINDS: { kind: DocKind; label: string; hint: string }[] = [
  { kind: "lease", label: "Lease", hint: "Your signed lease or an amendment" },
  { kind: "invoice", label: "Invoice", hint: "A monthly rent statement or invoice" },
  { kind: "renewal", label: "Renewal offer", hint: "The proposed renewal terms" },
];
const ACCEPT = ["application/pdf", "image/png", "image/jpeg"];
const MAX_BYTES = 20 * 1024 * 1024;

type State =
  | { status: "idle" }
  | { status: "reading"; fileName: string }
  | { status: "error"; error: string }
  | { status: "done"; doc: ExtractedDocument };

export function UploadPanel() {
  const fixture = useFixture();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<DocKind>("lease");
  const [state, setState] = useState<State>({ status: "idle" });
  const [dragging, setDragging] = useState(false);

  async function handle(file: File | undefined) {
    if (!file) return;
    if (!ACCEPT.includes(file.type)) {
      setState({ status: "error", error: "Upload a PDF, PNG or JPEG file." });
      return;
    }
    if (file.size > MAX_BYTES) {
      setState({ status: "error", error: "That file is over 20 MB. Upload a smaller copy." });
      return;
    }
    setState({ status: "reading", fileName: file.name });
    try {
      const doc = await api.extractDocument(file, kind, fixture);
      setState({ status: "done", doc });
    } catch (err) {
      setState({ status: "error", error: err instanceof Error ? err.message : "We couldn't read that file." });
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  const busy = state.status === "reading";
  return (
    <div>
      <div role="radiogroup" aria-label="Document type" className="flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            role="radio"
            aria-checked={kind === k.kind}
            disabled={busy}
            onClick={() => setKind(k.kind)}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm transition-colors disabled:opacity-50",
              kind === k.kind
                ? "border-foreground bg-foreground text-background"
                : "border-foreground/20 hover:border-foreground/50",
            )}
          >
            {k.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{KINDS.find((k) => k.kind === kind)?.hint}.</p>

      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!busy) void handle(e.dataTransfer.files[0]);
        }}
        className={cn(
          "mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 border border-dashed p-8 text-center transition-colors",
          dragging ? "border-foreground bg-foreground/[0.03]" : "border-foreground/25 hover:border-foreground/50",
          busy && "pointer-events-none opacity-60",
        )}
      >
        <UploadIcon className="size-6 text-muted-foreground" aria-hidden="true" />
        <span className="text-sm font-medium">
          {busy ? "Reading your document…" : "Drop a file here or choose one"}
        </span>
        <span className="text-xs text-muted-foreground">PDF, PNG or JPEG, up to 20 MB</span>
        <input
          ref={input}
          id={inputId}
          type="file"
          accept={ACCEPT.join(",")}
          className="sr-only"
          disabled={busy}
          onChange={(e) => void handle(e.target.files?.[0])}
        />
      </label>

      <div aria-live="polite" className="mt-6">
        {state.status === "reading" ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <FileTextIcon className="size-4" aria-hidden="true" />
            {state.fileName}
          </p>
        ) : null}
        {state.status === "error" ? (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {state.error}
          </p>
        ) : null}
        {state.status === "done" ? <Extracted doc={state.doc} onClear={() => setState({ status: "idle" })} /> : null}
      </div>
    </div>
  );
}

function Extracted({ doc, onClear }: { doc: ExtractedDocument; onClear: () => void }) {
  return (
    <div className="space-y-5 border border-foreground/10 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{doc.fileName}</p>
          <p className="text-sm text-muted-foreground">Check what we read against your document.</p>
        </div>
        <ConfidenceBadge confidence={doc.confidence} />
      </div>

      {doc.warnings.length > 0 ? (
        <ul className="space-y-2 border-l-2 border-[#fbb315] bg-foreground/[0.025] p-4 text-sm">
          {doc.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      ) : null}

      {doc.lease ? <LeaseSummary lease={doc.lease} /> : null}
      {doc.invoice ? <InvoiceSummary invoice={doc.invoice} /> : null}
      {!doc.lease && !doc.invoice ? (
        <p className="text-sm text-muted-foreground">
          We couldn&apos;t read any terms from this file. Try a clearer copy or a different page.
        </p>
      ) : null}

      <Button variant="outline" size="sm" className="rounded-full px-4" onClick={onClear}>
        Upload another
      </Button>
    </div>
  );
}

function Row({ label, value, source }: { label: string; value: string; source?: string }) {
  return (
    <div className="py-3">
      <div className="flex items-baseline justify-between gap-4">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className="text-sm font-medium tabular-nums">{value}</dd>
      </div>
      {source ? <p className="mt-1 text-xs leading-relaxed text-muted-foreground">“{source}”</p> : null}
    </div>
  );
}

function LeaseSummary({ lease }: { lease: LeaseTerms }) {
  return (
    <dl className="divide-y divide-foreground/10 border-y border-foreground/10">
      <Row label="Lease term" value={`${formatDate(lease.startDate)} to ${formatDate(lease.endDate)}`} />
      <Row label="Monthly rent" value={fmt(lease.monthlyRent)} source={lease.rentSource?.excerpt} />
      {lease.fees.map((f) => (
        <Row key={f.id} label={f.description} value={fmt(f.amount)} source={f.source?.excerpt} />
      ))}
      {lease.concessions.map((c) => (
        <Row key={c.id} label={`Concession: ${c.description}`} value={`−${fmt(c.amount)}`} source={c.source?.excerpt} />
      ))}
      {lease.lateFee ? (
        <Row
          label="Late fee"
          value={fmt(lease.lateFee.amount)}
          source={
            lease.lateFee.source?.excerpt ?? `Due on day ${lease.lateFee.dueDay}, ${lease.lateFee.graceDays} grace days`
          }
        />
      ) : null}
      {lease.managerEmail ? <Row label="Property manager" value={lease.managerEmail} /> : null}
    </dl>
  );
}

function InvoiceSummary({ invoice }: { invoice: Invoice }) {
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">
        {formatPeriod(invoice.period)} · due {formatDate(invoice.dueDate)}
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Charge</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invoice.lines.map((l) => (
            <TableRow key={l.id}>
              <TableCell className="whitespace-normal">{l.description}</TableCell>
              <TableCell className="text-right tabular-nums">{fmt(l.amount)}</TableCell>
            </TableRow>
          ))}
          <TableRow className="border-t border-foreground/30">
            <TableCell className="font-medium">Total</TableCell>
            <TableCell className="text-right font-medium tabular-nums">{fmt(invoice.total)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
