"use client";
// Review, edit and approve a drafted inquiry. The server only sends what the renter approved here: the approval is
// bound to the exact to / subject / body that this form submits.
import { ChevronLeftIcon, BookOpenIcon, CheckIcon, TriangleAlertIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppLink } from "@/components/app-link";
import { EvidenceCard } from "@/components/app/evidence-card";
import { PageHeader } from "@/components/app/page-header";
import { ApiBoundary, ErrorBlock, LoadingBlock } from "@/components/app/states";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useApi, useFixture, useFixtureQuery } from "@/components/use-api";
import { api, ApiClientError } from "@/lib/api";
import type { InquiryDraft } from "@/lib/contracts";
import { looksLikeEmail } from "@/lib/ui";
import { cn } from "@/lib/utils";

const PLACEHOLDER = /\[Your name\]/i;

type Load =
  | { status: "loading" }
  | { status: "error"; error: string; existingId?: string }
  | { status: "ready"; draft: InquiryDraft };

export function InquiryComposer({ findingIds }: { findingIds: string[] }) {
  const fixture = useFixture();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const started = useRef<string | null>(null);

  // One draft request per (findings, attempt): a dev double-render must not create two drafts.
  const key = `${findingIds.join(",")}#${attempt}#${fixture ?? ""}`;
  useEffect(() => {
    if (findingIds.length === 0 || started.current === key) return;
    started.current = key;
    api.draftInquiry(findingIds, fixture).then(
      (draft) => setLoad({ status: "ready", draft }),
      (err: unknown) => {
        // The server refuses a second inquiry for a finding that already has an open one: point at that one.
        const existingId =
          err instanceof ApiClientError && err.code === "inquiry_exists"
            ? /\(([^)]+)\)/.exec(err.message)?.[1]
            : undefined;
        setLoad({ status: "error", error: err instanceof Error ? err.message : String(err), existingId });
      },
    );
  }, [key, findingIds, fixture]);

  if (load.status === "ready") return <Editor draft={load.draft} />;
  if (findingIds.length === 0) {
    return (
      <>
        <PageHeader eyebrow="New inquiry" title="Nothing to draft yet" />
        <ErrorBlock message="Open a finding and choose “Draft inquiry” to start." />
      </>
    );
  }
  if (load.status === "loading") {
    return (
      <>
        <PageHeader
          eyebrow="New inquiry"
          title="Drafting your message…"
          description="Nothing is sent. You'll review it first."
        />
        <LoadingBlock rows={2} label="Drafting your inquiry" />
      </>
    );
  }
  if (load.existingId) {
    return (
      <>
        <PageHeader eyebrow="New inquiry" title="You already have an inquiry open for this" />
        <div className="flex flex-col items-start gap-3 border border-foreground/10 p-6 sm:p-8">
          <p className="max-w-lg text-sm leading-relaxed text-muted-foreground">
            We don&apos;t send a second message about a charge you have already asked about. Follow up on the open
            inquiry instead.
          </p>
          <AppLink
            href={`/inquiries/${encodeURIComponent(load.existingId)}`}
            className={cn(buttonVariants({ size: "lg" }), "h-11 rounded-full px-6")}
          >
            View inquiry
          </AppLink>
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader eyebrow="New inquiry" title="We couldn't draft that" />
      <ErrorBlock
        message={load.error}
        onRetry={() => {
          setLoad({ status: "loading" });
          setAttempt((a) => a + 1);
        }}
      />
    </>
  );
}

function Editor({ draft }: { draft: InquiryDraft }) {
  const router = useRouter();
  const fixture = useFixture();
  const q = useFixtureQuery();
  const [to, setTo] = useState(draft.to);
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  const submit = useRef<HTMLButtonElement>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const hasPlaceholder = PLACEHOLDER.test(body) || PLACEHOLDER.test(subject);
  const problems: string[] = [];
  if (!looksLikeEmail(to) || /[,;]/.test(to)) problems.push("Enter the property manager's email address.");
  if (!subject.trim()) problems.push("Add a subject.");
  if (!body.trim()) problems.push("Add a message.");
  if (hasPlaceholder) problems.push("Replace [Your name] with your name.");
  const ready = problems.length === 0;

  async function approve() {
    setSending(true);
    setError(undefined);
    try {
      const thread = await api.approveInquiry(draft.id, { to: to.trim(), subject: subject.trim(), body }, fixture);
      toast.success("Inquiry approved");
      router.push(`/inquiries/${encodeURIComponent(thread.id)}${q}`);
    } catch (err) {
      setError(err instanceof ApiClientError || err instanceof Error ? err.message : "Something went wrong.");
      setSending(false);
    }
  }

  const single = draft.findingIds.length === 1;
  const back = single ? `/findings/${encodeURIComponent(draft.findingIds[0])}` : "/dashboard";
  const fieldStyle =
    "rounded-none border-none px-0 py-2 text-base caret-[#eca8d6] shadow-none focus-visible:ring-0 motion-reduce:transition-none md:text-base dark:bg-transparent";
  const fieldLabel =
    "font-mono text-xs tracking-[0.14em] text-foreground/65 uppercase group-focus-within:text-[#eca8d6] motion-safe:transition-colors";
  const headerRow =
    "group grid items-center gap-x-4 border-b border-foreground/15 pt-3 pb-1 focus-within:border-[#eca8d6]/65 motion-safe:transition-colors sm:grid-cols-[5rem_minmax(0,1fr)] sm:py-2";

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <AppLink
          href={back}
          className="group inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground motion-safe:transition-colors"
        >
          <ChevronLeftIcon
            aria-hidden="true"
            className="size-4 motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5"
          />
          {single ? "Back to finding" : "Dashboard"}
        </AppLink>
        <Dialog>
          <DialogTrigger
            render={
              <Button
                variant="outline"
                className="h-11 gap-2 rounded-full px-3 motion-reduce:transition-none sm:px-5 dark:border-foreground/25 dark:hover:border-foreground/60"
              />
            }
          >
            <BookOpenIcon aria-hidden="true" />
            View evidence
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-background ring-foreground/25 motion-reduce:animate-none sm:max-w-3xl">
            <DialogHeader className="pr-8">
              <DialogTitle className="font-display text-2xl font-normal tracking-tight sm:text-3xl">
                Supporting evidence
              </DialogTitle>
              <DialogDescription>Close this view to return to your edits.</DialogDescription>
            </DialogHeader>
            <DraftEvidence draft={draft} />
          </DialogContent>
        </Dialog>
      </div>
      <p className="mb-3 inline-flex items-center gap-3 font-mono text-xs tracking-[0.18em] text-muted-foreground uppercase">
        <span className="h-px w-8 bg-foreground/30" aria-hidden="true" />
        New inquiry{fixture ? " · Demo data" : ""}
      </p>
      <h1 className="mb-6 font-display text-4xl leading-[1.05] tracking-tight sm:mb-8 sm:text-5xl">
        Review your inquiry
      </h1>
      <form
        className="border border-foreground/20 bg-card px-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 sm:px-8"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !sending) {
            setError(undefined);
            setConfirming(true);
          }
        }}
      >
        <div className={headerRow}>
          <label htmlFor="to" className={fieldLabel}>
            To
          </label>
          {/* Wrap long addresses on phones while keeping the mail headers single-line values. */}
          <Textarea
            id="to"
            inputMode="email"
            rows={1}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            value={to}
            onChange={(e) => setTo(e.target.value.replace(/[\r\n]+/g, ""))}
            className={cn(fieldStyle, "min-h-11 resize-none leading-7 wrap-anywhere")}
          />
        </div>
        <div className={headerRow}>
          <label htmlFor="subject" className={fieldLabel}>
            Subject
          </label>
          <Textarea
            id="subject"
            rows={1}
            value={subject}
            onChange={(e) => setSubject(e.target.value.replace(/[\r\n]+/g, " "))}
            className={cn(fieldStyle, "min-h-11 resize-none font-medium leading-7 wrap-anywhere")}
          />
        </div>
        <div className="group border-b border-foreground/15 py-4 focus-within:border-[#eca8d6]/65 motion-safe:transition-colors">
          <label htmlFor="body" className={cn(fieldLabel, "mb-1 block")}>
            Message
          </label>
          <Textarea
            id="body"
            rows={12}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className={cn(fieldStyle, "min-h-64 leading-relaxed")}
          />
        </div>
        <div className="space-y-4 py-5">
          {!draft.groundedOk && (
            <p role="alert" className="text-sm font-medium text-destructive">
              Some amounts or dates in this draft could not be verified. Check the evidence before you approve.
            </p>
          )}
          {problems.length > 0 ? (
            <ul className="space-y-1 text-sm" aria-live="polite">
              {problems.map((p) => (
                <li key={p} className="flex items-start gap-2">
                  <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-[#eca8d6]" aria-hidden="true" />
                  {p}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              Nothing is sent until you confirm on the next screen.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-4 sm:gap-6">
              <AppLink
                href="/dashboard"
                className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                Cancel
              </AppLink>
              <Button
                ref={submit}
                type="submit"
                size="lg"
                disabled={!ready || sending}
                className="h-11 rounded-full px-5 motion-safe:duration-200 motion-reduce:transition-none disabled:bg-foreground/15 disabled:text-foreground/75 disabled:opacity-100"
              >
                Approve and send
              </Button>
            </div>
          </div>
        </div>
      </form>

      <Dialog
        open={confirming}
        onOpenChange={(o) => {
          if (!sending) setConfirming(o);
        }}
      >
        <DialogContent
          className="max-h-[90dvh] overflow-y-auto rounded-xl wrap-anywhere ring-foreground/25 motion-reduce:animate-none sm:max-w-lg"
          initialFocus={keepEditing}
          finalFocus={submit}
          showCloseButton={false}
        >
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-normal tracking-tight sm:text-3xl">
              Send this inquiry?
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              You&apos;re approving this message to <strong className="text-foreground">{to.trim()}</strong>. You
              can&apos;t edit it after it&apos;s sent.
            </DialogDescription>
          </DialogHeader>
          <p className="border-t border-foreground/15 pt-4 font-medium">{subject.trim()}</p>
          <p tabIndex={0} className="max-h-[35dvh] overflow-y-auto leading-relaxed whitespace-pre-wrap">
            {body}
          </p>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter className="flex-col border-foreground/15">
            <Button
              ref={keepEditing}
              variant="outline"
              className="h-11 rounded-full px-5 motion-reduce:transition-none"
              disabled={sending}
              onClick={() => setConfirming(false)}
            >
              Keep editing
            </Button>
            <Button
              className="h-11 rounded-full px-5 motion-reduce:transition-none"
              disabled={sending}
              onClick={approve}
            >
              {sending ? "Sending…" : "Approve and send"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DraftEvidence({ draft }: { draft: InquiryDraft }) {
  const audit = useApi(api.audit);

  return (
    <>
      <ApiBoundary state={audit}>
        {(a) =>
          draft.findingIds.map((id) => {
            const finding = a.findings.find((f) => f.id === id);
            if (!finding) return <p key={id}>This finding is no longer in your current audit.</p>;
            return (
              <div key={id} className="space-y-3">
                <h2 className="text-base font-medium wrap-anywhere">{finding.title}</h2>
                <EvidenceCard finding={finding} />
              </div>
            );
          })
        }
      </ApiBoundary>
      <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
        {draft.groundedOk ? (
          <CheckIcon className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
        ) : (
          <TriangleAlertIcon className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
        )}
        <span>
          {draft.generatedBy === "claude"
            ? "AI drafted the original message."
            : "The original message uses a template."}{" "}
          {draft.groundedOk
            ? "Its amounts and dates matched the evidence. Check any changes you make."
            : "Some amounts or dates could not be verified. Check each one before you approve."}
        </span>
      </p>
      <details className="group">
        <summary className="cursor-pointer py-3 font-medium hover:text-[#eca8d6] motion-safe:transition-colors">
          Why this is worth asking
        </summary>
        <p className="leading-relaxed wrap-anywhere motion-safe:group-open:animate-in motion-safe:group-open:fade-in motion-safe:group-open:slide-in-from-top-1 motion-safe:duration-200">
          {draft.explanation}
        </p>
      </details>
    </>
  );
}
