"use client";

import { CheckCircle2, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useFixture } from "@/components/use-api";
import type { Fixture } from "@/lib/api";
import type { InquiryThread, InquiryStatus } from "@/lib/contracts";

export type Thread = InquiryThread & { body?: string };

export const statuses: Record<InquiryStatus, string> = {
  drafted: "Draft",
  approved: "Approved",
  sent: "Sent",
  awaiting_response: "Awaiting reply",
  under_review: "Under review",
  resolved: "Resolved",
  closed: "Closed",
  failed: "Failed",
};

export function isActiveInquiry(thread: InquiryThread) {
  return thread.status !== "resolved" && thread.status !== "closed";
}

export function timestamp(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// The fixture APIs are stateless. Keep edited demo threads in this tab, scoped to the selected audit.
const key = (fixture: Fixture) => "recoup:inquiries:" + (fixture ?? "issues");
const memory = new Map<string, Thread[]>();

export function mergeDemoInquiries(threads: InquiryThread[], fixture: Fixture): Thread[] {
  let edits = memory.get(key(fixture)) ?? [];
  try {
    const saved = sessionStorage.getItem(key(fixture));
    if (!edits.length && saved) edits = JSON.parse(saved);
  } catch {
    /* Private browsing may block storage. */
  }
  return [...edits, ...threads.filter((t) => !edits.some((e) => e.id === t.id))];
}

export function saveDemoThread(thread: Thread, fixture: Fixture) {
  const edits = [thread, ...mergeDemoInquiries([], fixture).filter((t) => t.id !== thread.id)];
  memory.set(key(fixture), edits);
  try {
    sessionStorage.setItem(key(fixture), JSON.stringify(edits));
  } catch {
    toast.info("Storage is unavailable. Refreshing will clear your changes.");
  }
}

export function InquiryBack() {
  const f = useFixture();
  return (
    <Link className="cluster muted text-sm w-fit hover:text-white" href={`/inquiries${f ? "?fixture=" + f : ""}`}>
      All inquiries
    </Link>
  );
}

export function Badge({ thread }: { thread: InquiryThread }) {
  return (
    <span className="chip whitespace-nowrap" style={{ color: isActiveInquiry(thread) ? "var(--pink)" : "#a6e3c2" }}>
      {isActiveInquiry(thread) ? <span className="size-1.5 rounded-full bg-current" /> : <CheckCircle2 size={13} />}
      {statuses[thread.status]}
    </span>
  );
}

export function InquiryPending({ error }: { error?: string }) {
  if (!error)
    return (
      <div className="panel cluster muted" role="status">
        <LoaderCircle size={18} className="motion-safe:animate-spin" /> Loading inquiry details…
      </div>
    );
  return (
    <div className="panel stack" role="alert">
      <h2>We couldn’t load this inquiry.</h2>
      <p className="muted wrap-anywhere">{error}</p>
      <button type="button" className="btn secondary w-fit" onClick={() => window.location.reload()}>
        Try again
      </button>
    </div>
  );
}
