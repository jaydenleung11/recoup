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
const ACCEPT = ["application/pdf"];
const MAX_BYTES = 5 * 1024 * 1024;

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type Selection = Pick<File, "name" | "size">;
type State =
  | { status: "idle" }
  | { status: "reading"; file: Selection }
  | { status: "error"; file: Selection; error: string }
  | { status: "done"; file: Selection; doc: ExtractedDocument };

export function UploadPanel() {
  const fixture = useFixture();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<DocKind>("lease");
  const [state, setState] = useState<State>({ status: "idle" });
  const [dragging, setDragging] = useState(false);
  const busy = state.status === "reading";
  const action = state.status === "idle" ? "Choose a file" : "Replace file";

  async function handle(file: File | undefined) {
    if (!file || busy) return;
    // Allow reselecting the same document, even after a validation error.
    if (input.current) input.current.value = "";
    const selected = { name: file.name, size: file.size };
    if (!ACCEPT.includes(file.type)) {
      setState({ status: "error", file: selected, error: "Upload a PDF file." });
      return;
    }
    if (file.size > MAX_BYTES) {
      setState({ status: "error", file: selected, error: "That file is over 5 MB. Upload a smaller copy." });
      return;
    }
    setState({ status: "reading", file: selected });
    try {
      const doc = await api.extractDocument(file, kind, fixture);
      setState({ status: "done", file: selected, doc });
    } catch (err) {
      setState({
        status: "error",
        file: selected,
        error: err instanceof Error ? err.message : "We couldn't read that file.",
      });
    }
  }

  function clear() {
    setState({ status: "idle" });
    input.current?.focus();
  }

  return (
    <div className="min-w-0 wrap-anywhere">
      <fieldset disabled={busy} className="flex flex-wrap gap-2 disabled:opacity-60">
        <legend className="sr-only">Document type</legend>
        {KINDS.map((k) => (
          <label
            key={k.kind}
            className={cn(
              "inline-flex min-h-11 cursor-pointer items-center rounded-[6px] border px-3 text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary",
              kind === k.kind
                ? "border-primary bg-secondary text-primary"
                : "border-border bg-card hover:border-primary",
            )}
          >
            <input
              className="sr-only"
              type="radio"
              name={`${inputId}-kind`}
              checked={kind === k.kind}
              onChange={() => {
                setKind(k.kind);
                setState({ status: "idle" });
              }}
            />
            {k.label}
          </label>
        ))}
      </fieldset>
      <p className="mt-2 text-sm text-muted-foreground">{KINDS.find((k) => k.kind === kind)?.hint}.</p>

      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy && e.dataTransfer.types.includes("Files")) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handle(e.dataTransfer.files[0]);
        }}
        className={cn(
          "mt-4 flex flex-col items-center justify-center gap-2 rounded-[6px] border border-dashed px-4 py-6 text-center has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary [&>*]:pointer-events-none",
          dragging ? "border-primary bg-secondary" : "border-foreground/40 bg-card",
          busy ? "cursor-wait" : "cursor-pointer hover:border-primary",
        )}
      >
        <UploadIcon className="size-5 text-primary" aria-hidden="true" />
        <span className="text-sm font-medium">
          {busy ? (
            "Reading your document…"
          ) : dragging ? (
            "Release to upload"
          ) : (
            <>
              <span className="text-primary underline underline-offset-4">{action}</span> or drop one here
            </>
          )}
        </span>
        <span id={`${inputId}-help`} className="text-sm text-muted-foreground">
          PDF only, up to 5 MB
        </span>
        <input
          ref={input}
          id={inputId}
          type="file"
          aria-label={action}
          aria-describedby={`${inputId}-help`}
          accept={ACCEPT.join(",")}
          className="sr-only"
          disabled={busy}
          onChange={(e) => void handle(e.target.files?.[0])}
        />
      </label>

      <div role="status" aria-atomic="true">
        {state.status !== "idle" ? (
          <div className="mt-4 flex items-center gap-3 border-y py-3 text-sm">
            <FileTextIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{state.file.name}</p>
              <p className="text-muted-foreground tabular-nums">
                {fileSize(state.file.size)} ·{" "}
                {busy ? "Reading…" : state.status === "done" ? "Ready for review" : "File not read"}
              </p>
            </div>
            {!busy ? (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 rounded-[6px]"
                onClick={clear}
                aria-label={`Clear ${state.file.name}`}
              >
                Clear
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {state.status === "error" ? (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-destructive">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {state.error}
        </p>
      ) : null}
      {state.status === "done" ? <Extracted doc={state.doc} onClear={clear} /> : null}
    </div>
  );
}

function Extracted({ doc, onClear }: { doc: ExtractedDocument; onClear: () => void }) {
  return (
    <div className="space-y-5 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Check what we read against your document.</p>
        <ConfidenceBadge confidence={doc.confidence} />
      </div>

      {doc.warnings.length > 0 ? (
        <ul className="list-disc space-y-2 rounded-[6px] border bg-card py-3 pr-4 pl-8 text-sm">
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

      <Button type="button" variant="outline" className="min-h-11 rounded-[6px] px-4" onClick={onClear}>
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
        <dd className="min-w-0 text-right text-sm font-medium tabular-nums">{value}</dd>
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
