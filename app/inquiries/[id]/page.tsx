"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { Check, Copy, Mail, Clock, CheckCircle2 } from "lucide-react";
import { useDemo } from "@/components/app-shell";
import { useApi, useFixture } from "@/components/use-api";
import {
  Badge,
  InquiryBack,
  InquiryPending,
  mergeDemoInquiries,
  saveDemoThread,
  statuses,
  timestamp,
  type Thread,
} from "@/components/inquiry-kit";
import { api, formatMoney } from "@/lib/api";
import type { InquiryStatus } from "@/lib/contracts";

export default function InquiryPage() {
  const { id } = useParams<{ id: string }>();
  const f = useFixture();
  return (
    <div className="stack">
      <InquiryBack />
      <Detail key={String(f) + ":" + id} id={id} />
    </div>
  );
}

function Detail({ id }: { id: string }) {
  const demo = useDemo();
  const state = useApi<Thread>(
    async (fixture) => {
      if (demo) {
        const cached = mergeDemoInquiries([], fixture).find((t) => t.id === id);
        if (cached) return cached;
        if (fixture === "clean" || id.startsWith("local-")) throw new Error("This inquiry isn’t in the selected demo.");
      }
      return api.inquiry(id, fixture);
    },
    [id, demo],
  );
  if (state.status !== "ok") return <InquiryPending error={state.status === "error" ? state.error : undefined} />;
  return <Timeline initial={state.data} />;
}

function ApprovedMessage({ thread }: { thread: Thread }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  if (!thread.body) return null;
  const { body, to, subject } = thread;
  async function copy() {
    try {
      await navigator.clipboard.writeText(body);
      setState("copied");
    } catch {
      setState("error");
    }
  }
  return (
    <section className="panel stack min-w-0">
      <h2 className="text-xl tracking-tight">Approved message</h2>
      <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere select-text">{body}</p>
      <div className="cluster">
        <button className="btn secondary" onClick={copy}>
          {state === "copied" ? (
            <>
              <Check size={16} /> Copied
            </>
          ) : (
            <>
              <Copy size={16} /> Copy message
            </>
          )}
        </button>
        <a
          className="btn"
          href={`mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}
        >
          <Mail size={16} /> Open email app
        </a>
      </div>
      {state === "error" && <p role="alert">Select the text above to copy it manually.</p>}
      <p className="text-sm muted">Recoup hasn’t sent an email. Opening your email app creates a draft.</p>
    </section>
  );
}

const editableStatuses: InquiryStatus[] = ["sent", "awaiting_response", "under_review", "resolved", "closed"];

function Timeline({ initial }: { initial: Thread }) {
  const [thread, setThread] = useState(initial);
  const [status, setStatus] = useState<InquiryStatus>(initial.status);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const demo = useDemo();
  const f = useFixture();

  async function save() {
    setBusy(true);
    setError("");
    try {
      const summary = [
        status !== thread.status ? "Status changed to " + statuses[status].toLowerCase() + "." : "",
        note.trim(),
      ]
        .filter(Boolean)
        .join(" ");
      const local = demo && thread.id.startsWith("local-");
      const updated = local ? undefined : await api.updateInquiryStatus(thread.id, { status, note: summary }, f);
      const next: Thread = demo
        ? {
            ...thread,
            status,
            events: [
              ...thread.events,
              {
                at: new Date().toISOString(),
                type: status === thread.status ? "note" : "status_change",
                summary,
              },
            ],
          }
        : updated!;
      if (demo) saveDemoThread(next, f);
      setThread(next);
      setNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t save your update.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="stack">
        <div className="cluster">
          <Badge thread={thread} />
          {thread.recovered && (
            <span className="text-[#a6e3c2] text-sm">{formatMoney(thread.recovered)} recovered</span>
          )}
        </div>
        <h1 className="page-title wrap-anywhere max-w-4xl">{thread.subject}</h1>
        <p className="muted wrap-anywhere">To {thread.to}</p>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="stack min-w-0">
          <ApprovedMessage thread={thread} />
          <section className="panel stack">
            <h2 className="text-xl tracking-tight">Timeline</h2>
            <ol aria-live="polite">
              {[...thread.events].reverse().map((event, index) => (
                <li
                  key={event.at + index}
                  className="relative flex items-start gap-3 pb-6 last:pb-0 before:absolute before:top-6 before:left-[9px] before:bottom-1 before:w-px before:bg-[var(--line)] last:before:hidden"
                >
                  {index === 0 ? (
                    <CheckCircle2 size={19} className="mt-0.5 shrink-0 text-[var(--pink)]" />
                  ) : (
                    <Clock size={19} className="muted mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="wrap-anywhere">{event.summary}</p>
                    <time className="muted text-xs" dateTime={event.at}>
                      {timestamp(event.at)}
                    </time>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <form
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <h2 className="text-xl tracking-tight">Update inquiry</h2>
          <label className="grid gap-2 text-sm">
            Status
            <select
              className="field max-sm:text-base"
              disabled={busy}
              value={status}
              onChange={(e) => setStatus(e.target.value as InquiryStatus)}
            >
              {!editableStatuses.includes(thread.status) && (
                <option value={thread.status}>{statuses[thread.status]}</option>
              )}
              {editableStatuses.map((s) => (
                <option key={s} value={s}>
                  {statuses[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm">
            Note (optional)
            <textarea
              className="field max-sm:text-base resize-y"
              rows={4}
              maxLength={500}
              placeholder="What did your property manager say?"
              disabled={busy}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="text-[var(--pink)]">
              {error}
            </p>
          )}
          <button className="btn disabled:opacity-50" disabled={busy || (thread.status === status && !note.trim())}>
            {busy ? "Saving…" : "Save update"}
          </button>
          {demo && <p className="muted text-sm">Demo updates stay in this tab.</p>}
        </form>
      </div>
    </>
  );
}
