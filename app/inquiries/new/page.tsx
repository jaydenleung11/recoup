"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Check, ChevronRight, FileText, Pencil, ShieldCheck } from "lucide-react";
import { useDemo } from "@/components/app-shell";
import { useApi, useFixture } from "@/components/use-api";
import { InquiryBack, InquiryPending, saveDemoThread } from "@/components/inquiry-kit";
import { api, formatMoney } from "@/lib/api";
import type { Finding, InquiryDraft } from "@/lib/contracts";

// The demo API supplies a single rent template. Use each other charge's actual evidence instead.
function messageFor(draft: InquiryDraft, finding: Finding, demo: boolean) {
  if (!demo || draft.generatedBy !== "template" || finding.kind === "rent_mismatch") return draft;
  const period = new Date(finding.period + "-01T00:00:00Z").toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const amount = formatMoney(finding.recoverable);
  const [topic, question] = {
    duplicate_charge: [
      "amenity fee",
      `I see two amenity fees of ${amount} each, but Section 4.2 of my lease lists a single monthly fee. Could you check whether both charges apply?`,
    ],
    late_fee_on_time: [
      "late fee",
      `I see a late fee of ${amount}, although my automatic payment went through on the due date. Could you verify the payment date and let me know whether the fee applies?`,
    ],
    unexplained_fee: [
      "administrative fee",
      `I noticed an administrative fee of ${amount} and couldn't find it in my lease. Could you clarify what it covers and where it appears in my agreement?`,
    ],
    utility_anomaly: [
      "water bill",
      `My water bill was ${amount} higher than the average for the past three months. Could you share the meter readings or a breakdown of this bill?`,
    ],
    missing_concession: [
      "rent credit",
      `I was expecting a credit of ${amount}. Could you check whether it will be applied to my account?`,
    ],
  }[finding.kind];
  return {
    ...draft,
    subject: `Question about my ${period} ${topic}`,
    body: `Hello,\n\nI have a question about my ${period} statement. ${question}\n\nThank you,\nAlex Demo`,
  };
}

export default function NewInquiry() {
  const id = useSearchParams().get("finding");
  const fixture = useFixture();
  return (
    <div className="stack">
      <InquiryBack />
      <Draft key={String(fixture) + ":" + id} id={id} />
    </div>
  );
}

function Draft({ id }: { id: string | null }) {
  const f = useFixture();
  const state = useApi(
    async (fixture) => {
      const { findings } = await api.audit(fixture);
      const finding = findings.find((item) => item.id === id);
      const draft = finding ? await api.draftInquiry([finding.id], fixture) : null;
      return { findings, finding, draft };
    },
    [id],
  );
  if (state.status !== "ok") return <InquiryPending error={state.status === "error" ? state.error : undefined} />;
  const { findings, finding, draft } = state.data;
  if (finding && draft) return <Compose finding={finding} draft={draft} />;
  return (
    <>
      <header>
        <p className="eyebrow">New inquiry</p>
        <h1 className="page-title">Choose a charge</h1>
      </header>
      <section className="panel">
        {!findings.length ? (
          <div className="stack">
            <p>You have no flagged charges to ask about.</p>
            <Link className="btn secondary w-fit" href={`/dashboard${f ? "?fixture=" + f : ""}`}>
              View audit
            </Link>
          </div>
        ) : (
          findings.map((item) => (
            <Link
              key={item.id}
              href={`/inquiries/new?finding=${encodeURIComponent(item.id)}${f ? "&fixture=" + f : ""}`}
              className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 py-5 hover:text-[var(--pink)] border-b border-[var(--line)] last:border-0"
            >
              <span>{item.title}</span>
              <span className="text-[var(--pink)]">{formatMoney(item.recoverable)}</span>
              <ChevronRight size={17} />
            </Link>
          ))
        )}
      </section>
    </>
  );
}

function Compose({ finding, draft }: { finding: Finding; draft: InquiryDraft }) {
  const router = useRouter();
  const f = useFixture();
  const demo = useDemo();
  const q = f ? "?fixture=" + f : "";
  const [message, setMessage] = useState(() => {
    const { to, subject, body } = messageFor(draft, finding, demo);
    return { to, subject, body };
  });
  const [tone, setTone] = useState("Original");
  const [bodies, setBodies] = useState<Record<string, string>>(() => ({
    Original: message.body,
    Friendly: message.body
      .replace(/^Hello,/, "Hi there,\n\nI hope your week is going well.")
      .replace("Thank you,", "Thanks for looking into this!"),
    Formal: message.body
      .replace(/^Hello,/, "Dear Property Management Team,")
      .replace("Thank you,", "Thank you for your assistance.\n\nSincerely,"),
  }));
  function switchTone(next: string) {
    if (next === tone) return;
    setBodies({ ...bodies, [tone]: message.body });
    setTone(next);
    setMessage({ ...message, body: bodies[next] });
  }
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function approve() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.approveInquiry(draft.id, message, f);
      const id = demo ? "local-" + crypto.randomUUID() : result.id;
      if (demo)
        saveDemoThread(
          {
            ...result,
            ...message,
            id,
            findingIds: [finding.id],
            events: result.events.map((e) =>
              e.type === "approved" ? { ...e, summary: "Message approved in the demo. No email was sent." } : e,
            ),
          },
          f,
        );
      router.replace(`/inquiries/${encodeURIComponent(id)}${q}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t save the inquiry. Please try again.");
      setBusy(false);
    }
  }

  return (
    <>
      <header>
        <p className="eyebrow">New inquiry · {review ? "02" : "01"} / 02</p>
        <h1 className="page-title" aria-live="polite">
          {review ? "Review your message" : "Draft inquiry"}
        </h1>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <section className="panel stack min-w-0">
          {review ? (
            <div className="stack wrap-anywhere letter-review">
              <p>
                <span className="muted mr-3">To</span>
                {message.to}
              </p>
              <h2 className="text-xl tracking-tight">{message.subject}</h2>
              <p className="whitespace-pre-wrap border-t pt-5 border-[var(--line)] leading-relaxed">{message.body}</p>
              {error && (
                <p role="alert" className="text-[var(--pink)]">
                  {error}
                </p>
              )}
              <div className="cluster">
                <button className="btn secondary" disabled={busy} onClick={() => setReview(false)}>
                  <Pencil size={16} /> Edit
                </button>
                <button className="btn" disabled={busy} onClick={approve}>
                  <Check size={17} />
                  {busy ? "Saving…" : demo ? "Approve demo inquiry" : "Approve inquiry"}
                </button>
              </div>
            </div>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                setReview(true);
                setError("");
                window.scrollTo(0, 0);
              }}
            >
              <label className="grid gap-2 text-sm">
                To
                <input
                  className="field max-sm:text-base"
                  type="email"
                  required
                  maxLength={254}
                  value={message.to}
                  onChange={(e) => setMessage({ ...message, to: e.target.value })}
                />
              </label>
              <label className="grid gap-2 text-sm">
                Subject
                <input
                  className="field max-sm:text-base"
                  required
                  maxLength={200}
                  value={message.subject}
                  onChange={(e) => setMessage({ ...message, subject: e.target.value })}
                />
              </label>
              {demo && (
                <div>
                  <p className="text-sm mb-2">Draft style</p>
                  <div role="group" aria-label="Draft style" className="flex gap-2 flex-wrap">
                    {Object.keys(bodies).map((option) => (
                      <button
                        type="button"
                        key={option}
                        aria-pressed={tone === option}
                        className="chip aria-pressed:text-(--pink) aria-pressed:border-(--pink)"
                        onClick={() => switchTone(option)}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                  <p className="muted text-xs mt-2">Each style keeps your edits while this draft is open.</p>
                </div>
              )}
              <label key={tone} className="grid gap-2 text-sm compose-body">
                Message
                <textarea
                  className="field max-sm:text-base resize-y"
                  required
                  maxLength={4000}
                  rows={10}
                  value={message.body}
                  onChange={(e) => setMessage({ ...message, body: e.target.value })}
                />
              </label>
              <button className="btn w-fit" disabled={!message.subject.trim() || !message.body.trim()}>
                Review inquiry
              </button>
            </form>
          )}
          <p className="flex gap-2 muted text-sm">
            <ShieldCheck size={18} className="shrink-0" />
            {demo
              ? "Use sample details only. Approval saves a demo thread in this tab. No email is sent."
              : "After approval, copy the message or open it in your email app to send."}
          </p>
        </section>
        <aside className="panel stack">
          <div className="cluster">
            <FileText size={17} />
            <p className="eyebrow">Supporting evidence</p>
          </div>
          <h2 className="text-xl tracking-tight">{finding.title}</h2>
          {finding.evidence.map((item, i) => (
            <div key={i}>
              <p className="text-sm mb-1 text-[var(--pink)]">{item.label}</p>
              <p className="muted text-sm leading-relaxed">{item.note}</p>
            </div>
          ))}
          <Link className="text-sm underline underline-offset-4 w-fit" href={`/inquiries/new${q}`}>
            Choose another charge
          </Link>
        </aside>
      </div>
    </>
  );
}
