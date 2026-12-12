"use client";
// Inquiries (Lane 1): every message the renter approved, its status and what was confirmed recovered.
import { ChevronRightIcon } from "lucide-react";
import { AppLink } from "@/components/app-link";
import { InquiryStatusDot } from "@/components/app/badges";
import { PageHeader } from "@/components/app/page-header";
import { ApiBoundary, EmptyBlock } from "@/components/app/states";
import { Stat } from "@/components/app/stat";
import { useApi } from "@/components/use-api";
import { api } from "@/lib/api";
import type { InquiryThread } from "@/lib/contracts";
import { ACTIVE_STATUSES, fmt, formatDate, sumMoney } from "@/lib/ui";

function lastActivity(t: InquiryThread): string | undefined {
  return t.events
    .map((e) => e.at)
    .sort()
    .at(-1);
}

export default function InquiriesPage() {
  const threads = useApi(api.inquiries);
  return (
    <>
      <PageHeader
        eyebrow="Inquiries"
        title="Your conversations with management"
        description="Every message here is one you approved. Track replies and record what you actually got back."
      />
      <ApiBoundary state={threads}>
        {(all) => {
          if (all.length === 0) {
            return (
              <EmptyBlock
                title="No inquiries yet"
                description="When you review a finding and approve an inquiry, it shows up here so you can follow it to a result."
                action={{ href: "/dashboard", label: "Go to the dashboard" }}
              />
            );
          }
          const sorted = [...all].sort((a, b) => (lastActivity(b) ?? "").localeCompare(lastActivity(a) ?? ""));
          const active = all.filter((t) => ACTIVE_STATUSES.includes(t.status)).length;
          const recovered = sumMoney(all.flatMap((t) => (t.recovered ? [t.recovered] : [])));
          return (
            <>
              <div className="mb-8 grid gap-3 sm:grid-cols-3">
                <Stat label="Total inquiries" value={all.length} />
                <Stat label="Active" value={active} />
                <Stat
                  label="Confirmed recovered"
                  value={fmt(recovered)}
                  valueClassName={recovered.cents > 0 ? "text-[#0aac23]" : undefined}
                  hint="Only amounts you confirmed"
                />
              </div>
              <ul className="space-y-3">
                {sorted.map((t) => {
                  const last = lastActivity(t);
                  return (
                    <li key={t.id}>
                      <AppLink
                        href={`/inquiries/${encodeURIComponent(t.id)}`}
                        className="group flex items-center gap-4 border border-foreground/10 p-5 transition-colors hover:border-foreground/30 hover:bg-foreground/[0.02] sm:p-6"
                      >
                        <div className="min-w-0 flex-1">
                          <h2 className="truncate text-lg font-medium">{t.subject}</h2>
                          <p className="mt-1 truncate text-sm text-muted-foreground">
                            To {t.to}
                            {last ? ` · Last activity ${formatDate(last)}` : ""}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                            <InquiryStatusDot status={t.status} />
                            {t.recovered ? (
                              <span className="text-sm font-medium text-[#0aac23]">Recovered {fmt(t.recovered)}</span>
                            ) : null}
                          </div>
                        </div>
                        <ChevronRightIcon
                          className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </AppLink>
                    </li>
                  );
                })}
              </ul>
            </>
          );
        }}
      </ApiBoundary>
    </>
  );
}
