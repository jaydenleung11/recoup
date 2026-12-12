"use client";
// Inquiry thread (Lane 1): timeline, what it's about, and renter-confirmed status updates.
import { ChevronLeftIcon } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AppLink } from "@/components/app-link";
import { InquiryStatusDot } from "@/components/app/badges";
import { InquiryTimeline } from "@/components/app/inquiry-timeline";
import { PageHeader, SectionLabel } from "@/components/app/page-header";
import { ApiBoundary } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApi, useFixture } from "@/components/use-api";
import { api } from "@/lib/api";
import type { InquiryStatus, InquiryThread } from "@/lib/contracts";
import { fmt, INQUIRY_STATUS, MANUAL_STATUSES, money, parseDollars } from "@/lib/ui";
import { cn } from "@/lib/utils";

export default function InquiryPage() {
  const { id } = useParams<{ id: string }>();
  const thread = useApi((f) => api.inquiry(id, f), [id]);
  const audit = useApi((f) => api.audit(f));
  const titles = new Map(audit.status === "ok" ? audit.data.findings.map((f) => [f.id, f.title] as const) : []);
  return (
    <>
      <AppLink
        href="/inquiries"
        className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeftIcon className="size-4" aria-hidden="true" />
        Inquiries
      </AppLink>
      <ApiBoundary state={thread}>{(t) => <ThreadView key={t.id} initial={t} titles={titles} />}</ApiBoundary>
    </>
  );
}

function ThreadView({ initial, titles }: { initial: InquiryThread; titles: Map<string, string> }) {
  const fixture = useFixture();
  const [thread, setThread] = useState(initial);
  const [status, setStatus] = useState<InquiryStatus>(
    MANUAL_STATUSES.includes(initial.status) ? initial.status : "awaiting_response",
  );
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const closed = thread.status === "closed";
  const wantsAmount = status === "resolved";
  const cents = amount.trim() ? parseDollars(amount) : null;
  const amountInvalid = wantsAmount && amount.trim() !== "" && cents === null;

  async function save() {
    setSaving(true);
    setError(undefined);
    try {
      const next = await api.updateInquiryStatus(
        thread.id,
        {
          status,
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(wantsAmount && cents ? { recovered: money(cents) } : {}),
        },
        fixture,
      );
      setThread(next);
      setNote("");
      setAmount("");
      toast.success("Inquiry updated");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Inquiry"
        title={thread.subject}
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <InquiryStatusDot status={thread.status} className="text-foreground" />
            <span>To {thread.to}</span>
          </span>
        }
      />
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-10 lg:col-span-7">
          <section>
            <SectionLabel>Activity</SectionLabel>
            <div className="mt-6">
              <InquiryTimeline events={thread.events} />
            </div>
          </section>
          <section>
            <SectionLabel>About</SectionLabel>
            <ul className="mt-4 space-y-2 text-sm">
              {thread.findingIds.map((fid) => (
                <li key={fid}>
                  <AppLink
                    href={`/findings/${encodeURIComponent(fid)}`}
                    className="underline underline-offset-4 hover:text-foreground"
                  >
                    {titles.get(fid) ?? "View the finding"}
                  </AppLink>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="space-y-4 lg:col-span-5">
          {thread.recovered ? (
            <div className="border border-foreground p-6">
              <p className="text-sm text-muted-foreground">Confirmed recovered</p>
              <p className="mt-1 text-4xl font-semibold tracking-tight text-[#0aac23]">{fmt(thread.recovered)}</p>
              <p className="mt-2 text-sm text-muted-foreground">Recorded by you.</p>
            </div>
          ) : null}

          <div className="border border-foreground/10 p-5 sm:p-6">
            <SectionLabel>Update this inquiry</SectionLabel>
            {closed ? (
              <p className="mt-4 text-sm text-muted-foreground">This inquiry is closed.</p>
            ) : (
              <form
                className="mt-4 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!amountInvalid) void save();
                }}
              >
                <fieldset className="space-y-2">
                  <legend className="mb-2 text-sm font-medium">Where does it stand?</legend>
                  {MANUAL_STATUSES.map((s) => (
                    <label
                      key={s}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 border p-3 text-sm transition-colors",
                        status === s ? "border-foreground" : "border-foreground/10 hover:border-foreground/30",
                      )}
                    >
                      <input
                        type="radio"
                        name="status"
                        value={s}
                        checked={status === s}
                        onChange={() => setStatus(s)}
                        className="accent-foreground"
                      />
                      {INQUIRY_STATUS[s].label}
                    </label>
                  ))}
                </fieldset>

                {wantsAmount ? (
                  <div className="space-y-2">
                    <label htmlFor="recovered" className="text-sm font-medium">
                      Amount credited or refunded
                    </label>
                    <Input
                      id="recovered"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      aria-invalid={amountInvalid}
                    />
                    <p className="text-xs text-muted-foreground">
                      {amountInvalid
                        ? "Enter a dollar amount, like 180 or 45.50."
                        : "Only enter what you have actually received. Leave blank if nothing was returned."}
                    </p>
                  </div>
                ) : null}

                <div className="space-y-2">
                  <label htmlFor="note" className="text-sm font-medium">
                    Note <span className="font-normal text-muted-foreground">(optional)</span>
                  </label>
                  <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
                </div>

                {error ? (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                ) : null}
                <Button type="submit" disabled={saving || amountInvalid} className="rounded-full px-5">
                  {saving ? "Saving…" : "Save update"}
                </Button>
              </form>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
