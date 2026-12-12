"use client";

import { useState } from "react";
import { ChevronRight, Inbox, Mail, Plus } from "lucide-react";
import Link from "next/link";
import { useDemo } from "@/components/app-shell";
import { useApi, useFixture } from "@/components/use-api";
import { Badge, InquiryPending, isActiveInquiry, mergeDemoInquiries, timestamp } from "@/components/inquiry-kit";
import { api, formatMoney } from "@/lib/api";

export default function InquiriesPage() {
  const f = useFixture();
  const demo = useDemo();
  const q = f ? `?fixture=${f}` : "";
  const [filter, setFilter] = useState("All");
  const state = useApi(
    async (fixture) => {
      const threads = await api.inquiries(fixture);
      return (demo ? mergeDemoInquiries(threads, fixture) : threads).sort((a, b) =>
        (b.events.at(-1)?.at ?? "").localeCompare(a.events.at(-1)?.at ?? ""),
      );
    },
    [demo],
  );
  const threads = state.status === "ok" ? state.data : [];
  const active = threads.filter(isActiveInquiry);
  const groups = { All: threads, Active: active, Completed: threads.filter((t) => !isActiveInquiry(t)) };
  const visible = groups[filter as keyof typeof groups];

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <p className="eyebrow">Property management</p>
          <h1 className="page-title">Inquiries</h1>
        </div>
        <Link href={`/inquiries/new${q}`} className="btn">
          <Plus size={17} /> New inquiry
        </Link>
      </header>
      {state.status !== "ok" ? (
        <InquiryPending error={state.status === "error" ? state.error : undefined} />
      ) : (
        <section className="panel">
          <div className="flex flex-wrap gap-x-6 gap-y-2 mb-2">
            {Object.entries(groups).map(([name, entries]) => (
              <button
                key={name}
                aria-pressed={filter === name}
                onClick={() => setFilter(name)}
                className="text-sm pb-3 border-b-2 border-transparent text-[var(--muted)] hover:text-white aria-pressed:border-[var(--pink)] aria-pressed:text-[var(--pink)]"
              >
                {name} <span className="text-xs ml-1">{entries.length}</span>
              </button>
            ))}
          </div>
          {visible.map((t) => {
            const last = t.events.at(-1);
            return (
              <Link
                key={t.id + filter}
                href={`/inquiries/${encodeURIComponent(t.id)}${q}`}
                className="mail-thread group grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-x-5 gap-y-3 items-center py-6 border-t border-[var(--line)]"
              >
                <span className="hidden sm:grid place-items-center size-12 bg-white/5 rounded-full text-[var(--pink)] group-hover:bg-pink-300/10">
                  <Mail size={20} />
                </span>
                <div className="min-w-0">
                  <p className="text-lg tracking-tight leading-snug group-hover:text-[var(--pink)] wrap-anywhere">
                    {t.subject}
                  </p>
                  <p className="muted text-sm truncate mt-1.5">{last?.summary ?? t.to}</p>
                </div>
                <div className="max-sm:row-start-2 flex flex-wrap sm:flex-col gap-2 items-center sm:items-end">
                  <Badge thread={t} />
                  {t.recovered ? (
                    <span className="text-xs text-[#a6e3c2]">{formatMoney(t.recovered)} recovered</span>
                  ) : (
                    last && (
                      <time className="muted text-xs" dateTime={last.at}>
                        {timestamp(last.at)}
                      </time>
                    )
                  )}
                </div>
                <ChevronRight className="muted group-hover:translate-x-0.5 transition-transform" size={17} />
              </Link>
            );
          })}
          {!visible.length && (
            <div className="py-12 text-center grid gap-3 justify-items-center">
              <Inbox size={28} className="text-[var(--pink)]" />
              <h2 className="text-xl">
                {filter === "All" ? "No inquiries yet" : `No ${filter.toLowerCase()} inquiries`}
              </h2>
              {threads.length ? (
                <button className="btn secondary" onClick={() => setFilter("All")}>
                  Show all
                </button>
              ) : (
                <>
                  <p className="muted text-sm">Open a flagged charge to draft a question for your building.</p>
                  <Link className="btn secondary" href={`/dashboard${q}`}>
                    View audit
                  </Link>
                </>
              )}
            </div>
          )}
        </section>
      )}
      {demo && <p className="muted text-sm">Demo changes stay in this browser tab. Recoup won’t send email.</p>}
    </div>
  );
}
