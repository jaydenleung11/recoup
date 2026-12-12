"use client";
// Review, edit and approve a drafted inquiry. The server only sends what the renter approved here: the approval is
// bound to the exact to / subject / body that this form submits.
import { CheckIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppLink } from "@/components/app-link";
import { PageHeader, SectionLabel } from "@/components/app/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/app/states";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useFixture, useFixtureQuery } from "@/components/use-api";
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

  // Once the draft is ready the editor owns the screen, even while router.push() is clearing the ?findings= param.
  if (load.status === "ready") return <Editor draft={load.draft} />;
  if (findingIds.length === 0) {
    return (
      <>
        <PageHeader eyebrow="New inquiry" title="Nothing to draft yet" />
        <ErrorBlock message="Open a finding and choose “Draft an inquiry” to start." />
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

  const hasPlaceholder = PLACEHOLDER.test(body) || PLACEHOLDER.test(subject);
  const problems: string[] = [];
  if (!looksLikeEmail(to)) problems.push("Enter the property manager's email address.");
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

  return (
    <>
      <PageHeader
        eyebrow="New inquiry"
        title="Review before anything is sent"
        description="This is a draft. Edit anything you like. It is only sent after you approve it."
      />
      <div className="grid gap-8 lg:grid-cols-12">
        <form
          className="space-y-5 lg:col-span-7"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) setConfirming(true);
          }}
        >
          <div className="space-y-2">
            <label htmlFor="to" className="text-sm font-medium">
              To
            </label>
            <Input id="to" type="email" value={to} onChange={(e) => setTo(e.target.value)} autoComplete="off" />
          </div>
          <div className="space-y-2">
            <label htmlFor="subject" className="text-sm font-medium">
              Subject
            </label>
            <Input id="subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="space-y-2">
            <label htmlFor="body" className="text-sm font-medium">
              Message
            </label>
            <Textarea
              id="body"
              rows={14}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="leading-relaxed"
            />
          </div>

          {problems.length > 0 ? (
            <ul className="space-y-1 text-sm text-muted-foreground" aria-live="polite">
              {problems.map((p) => (
                <li key={p} className="flex items-start gap-2">
                  <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-[#f18a59]" aria-hidden="true" />
                  {p}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button type="submit" size="lg" disabled={!ready} className="h-11 rounded-full px-6">
              Approve and send
            </Button>
            <AppLink
              href="/dashboard"
              className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              Cancel
            </AppLink>
          </div>
        </form>

        <aside className="space-y-4 lg:col-span-5">
          <div className="border border-foreground/10 p-5 sm:p-6">
            <SectionLabel>Before you send</SectionLabel>
            <ul className="mt-4 space-y-3 text-sm">
              <li className="flex items-start gap-3">
                {draft.groundedOk ? (
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-[#0aac23]" aria-hidden="true" />
                ) : (
                  <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-[#f18a59]" aria-hidden="true" />
                )}
                <span>
                  {draft.groundedOk
                    ? "Every amount and date in this draft matches your evidence."
                    : "Some amounts or dates could not be matched to your evidence. Check each number before you approve."}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <InfoIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>
                  {draft.generatedBy === "claude"
                    ? "Written by AI from your evidence, then checked against it."
                    : "Filled in from a standard template using your evidence."}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <InfoIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>It asks a question. It doesn&apos;t threaten or make legal claims.</span>
              </li>
            </ul>
          </div>
          <div className="border border-foreground/10 p-5 sm:p-6">
            <SectionLabel>Why it&apos;s worth asking</SectionLabel>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{draft.explanation}</p>
            <p className="mt-4 text-sm">
              {draft.findingIds.map((id, i) => (
                <span key={id}>
                  {i > 0 ? ", " : ""}
                  <AppLink
                    href={`/findings/${encodeURIComponent(id)}`}
                    className="underline underline-offset-4 hover:text-foreground"
                  >
                    View evidence{draft.findingIds.length > 1 ? ` ${i + 1}` : ""}
                  </AppLink>
                </span>
              ))}
            </p>
          </div>
        </aside>
      </div>

      <Dialog open={confirming} onOpenChange={(o) => (!sending ? setConfirming(o) : undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send this inquiry?</DialogTitle>
            <DialogDescription>
              Recoup will send exactly this message to <strong className="text-foreground">{to.trim()}</strong>. You
              can&apos;t edit it after it&apos;s sent.
            </DialogDescription>
          </DialogHeader>
          <p className="border-l-2 border-foreground/20 pl-3 text-sm">{subject.trim()}</p>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" className="rounded-full" disabled={sending} onClick={() => setConfirming(false)}>
              Keep editing
            </Button>
            <Button className="rounded-full" disabled={sending} onClick={approve}>
              {sending ? "Sending…" : "Approve and send"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
