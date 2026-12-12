"use client";
// Settings (Lane 1): connect Bilt, upload documents, switch demo scenarios.
import { CheckIcon, CopyIcon } from "lucide-react";
import { useState } from "react";
import { AppLink } from "@/components/app-link";
import { PageHeader, SectionLabel } from "@/components/app/page-header";
import { UploadPanel } from "@/components/app/upload-panel";
import { buttonVariants } from "@/components/ui/button";
import { useFixture } from "@/components/use-api";
import { cn } from "@/lib/utils";

const COMMAND = "pnpm bilt:sync";

export default function SettingsPage() {
  const fixture = useFixture();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(COMMAND);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Where your data comes from"
        description="Connect Bilt, or upload a lease and invoices. Recoup only reads. It never changes anything on your account."
      />

      <div className="space-y-12">
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <SectionLabel>Connect Bilt</SectionLabel>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Signing in happens in a window on your own computer, with your own Bilt account.
            </p>
          </div>
          <div className="space-y-4 lg:col-span-8">
            <div className="flex items-center justify-between gap-3 border border-foreground/10 bg-foreground/[0.025] px-4 py-3">
              <code className="font-mono text-sm">{COMMAND}</code>
              <button
                type="button"
                onClick={copy}
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {copied ? (
                  <CheckIcon className="size-4" aria-hidden="true" />
                ) : (
                  <CopyIcon className="size-4" aria-hidden="true" />
                )}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>Run the command in the project folder on your laptop.</li>
              <li>Sign in to Bilt in the window that opens.</li>
              <li>Come back here. Your charges appear on the dashboard.</li>
            </ol>
          </div>
        </section>

        <section className="grid gap-6 border-t border-foreground/10 pt-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <SectionLabel>Upload documents</SectionLabel>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              No Bilt account? Upload your lease and invoices instead. We show everything we read so you can check it.
            </p>
          </div>
          <div className="lg:col-span-8">
            <UploadPanel />
          </div>
        </section>

        <section className="grid gap-6 border-t border-foreground/10 pt-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <SectionLabel>Demo scenarios</SectionLabel>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Sample data for trying Recoup. Showing: {fixture ?? "issues found (default)"}.
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-3 lg:col-span-8">
            <AppLink
              href="/dashboard?fixture=issues"
              className={cn(
                buttonVariants({ variant: fixture === "issues" || !fixture ? "default" : "outline" }),
                "rounded-full px-5",
              )}
            >
              Issues found
            </AppLink>
            <AppLink
              href="/dashboard?fixture=clean"
              className={cn(
                buttonVariants({ variant: fixture === "clean" ? "default" : "outline" }),
                "rounded-full px-5",
              )}
            >
              Clean bill of health
            </AppLink>
          </div>
        </section>
      </div>
    </>
  );
}
