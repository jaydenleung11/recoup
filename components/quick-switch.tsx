"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CornerDownLeft, ReceiptText, Search, X, type LucideIcon } from "lucide-react";
import { useApi, useFixture } from "@/components/use-api";
import { api, formatMoney } from "@/lib/api";
import "./quick-switch.css";

type Pages = readonly (readonly [string, string, LucideIcon])[];
const keywords: Record<string, string> = {
  "/dashboard": "dashboard rent audit check score trend savings",
  "/inquiries": "inquiry messages email thread letters",
  "/market": "listings rentals compare neighborhood",
  "/renewal": "lease terms compare increase",
  "/connect": "connect bilt sync upload documents lease invoice pdf",
  "/upgrade": "upgrade subscription pricing plan",
  "/settings": "demo switch account preferences",
};

export function QuickSwitch({ pages, onOpen }: { pages: Pages; onOpen: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((!e.ctrlKey && !e.metaKey) || e.key.toLowerCase() !== "k" || e.altKey || e.isComposing) return;
      if (!dialog.current?.open && document.querySelector("dialog[open]")) return;
      e.preventDefault();
      if (e.repeat) return;
      if (dialog.current?.open) dialog.current.close();
      else trigger.current?.click();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  return (
    <>
      <button
        type="button"
        className="qs-open"
        ref={trigger}
        aria-label="Search Recoup"
        title="Search Recoup (⌘K or Ctrl+K)"
        aria-keyshortcuts="Control+k Meta+k"
        aria-haspopup="dialog"
        onClick={() => {
          onOpen();
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <Search size={18} />
        <kbd>⌘ K</kbd>
      </button>
      <dialog
        className="qs-modal"
        ref={dialog}
        aria-label="Search Recoup"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        {open && <SearchMenu pages={pages} close={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

type Result = { label: string; href: string; icon: LucideIcon; amount?: string; search: string };

function SearchMenu({ pages, close }: { pages: Pages; close: () => void }) {
  const fixture = useFixture();
  const suffix = fixture ? "?fixture=" + fixture : "";
  const audit = useApi(api.audit);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const options = useRef<HTMLDivElement>(null);
  const terms = query.trim().toLowerCase().split(/\s+/);
  const entries: Result[] = pages.map(([href, label, icon]) => ({ href, label, icon, search: keywords[href] ?? "" }));
  if (audit.status === "ok") {
    for (const item of audit.data.findings) {
      entries.push({
        href: "/findings/" + encodeURIComponent(item.id),
        label: item.title,
        icon: ReceiptText,
        amount: formatMoney(item.recoverable).replace(/\.00$/, ""),
        search: [
          item.period,
          item.kind.replaceAll("_", " "),
          item.confidence,
          "finding evidence",
          ...item.evidence.map((e) => e.note),
        ].join(" "),
      });
    }
  }
  const results = entries.filter((entry) => {
    const haystack = [entry.label, entry.amount, entry.search].join(" ").toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
  const current = results[index];
  function row(i: number) {
    return options.current?.querySelector<HTMLAnchorElement>("#qs-" + i);
  }
  function select(i: number) {
    if (!results.length) return;
    const next = (i + results.length) % results.length;
    setIndex(next);
    row(next)?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
  return (
    <div>
      <div className="qs-search">
        <Search size={21} />
        <input
          autoFocus
          placeholder="Search pages and findings"
          aria-label="Search pages and findings"
          role="combobox"
          aria-controls="qs-options"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-activedescendant={current ? "qs-" + index : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
            if (options.current) options.current.scrollTop = 0;
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              select(index + (e.key === "ArrowDown" ? 1 : -1));
            } else if (e.key === "Enter" && current) {
              e.preventDefault();
              row(index)?.click();
            }
          }}
        />
        <button aria-label="Close search" onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div ref={options} className="qs-results" role="listbox" id="qs-options" aria-label="Search results">
        {results.map(({ label, href, icon: Icon, amount }, i) => (
          <div key={href} role="presentation">
            {(!i || !!results[i - 1].amount !== !!amount) && (
              <p className="eyebrow" aria-hidden="true">
                {amount ? "Audit findings" : "Pages"}
              </p>
            )}
            <Link
              href={href + suffix}
              tabIndex={-1}
              role="option"
              aria-selected={index === i}
              id={"qs-" + i}
              onClick={close}
              onPointerMove={(e) => {
                if (e.pointerType === "mouse") setIndex(i);
              }}
            >
              <Icon size={17} />
              <span>{label}</span>
              {amount && <strong>{amount}</strong>}
            </Link>
          </div>
        ))}
        {!results.length && audit.status !== "loading" && (
          <p className="qs-status">No matches. Try a charge, amount or page name.</p>
        )}
        {audit.status !== "ok" && (
          <p className="qs-status">
            {audit.status === "loading"
              ? "Looking up findings…"
              : "Findings couldn’t load. You can still search pages."}
          </p>
        )}
      </div>
      <div className="qs-footer">
        <span role="status">
          {results.length} {results.length === 1 ? "result" : "results"}
        </span>
        <span>
          <ArrowUp size={13} />
          <ArrowDown size={13} /> Move
        </span>
        <span>
          <CornerDownLeft size={13} /> Open
        </span>
        <span>Esc to close</span>
      </div>
    </div>
  );
}
