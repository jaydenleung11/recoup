"use client";
// Nav shell + persistent DEMO DATA banner (shown while DATA_SOURCE is fixture). Lane 1 owns the design.
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

const NAV = [
  ["/", "Home"],
  ["/dashboard", "Dashboard"],
  ["/inquiries", "Inquiries"],
  ["/market", "Market"],
  ["/renewal", "Renewal"],
  ["/upgrade", "Upgrade"],
  ["/settings", "Settings"],
] as const;

export function AppShell({ children, demo }: { children: ReactNode; demo: boolean }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const fixture = params.get("fixture");
  const q = fixture ? `?fixture=${fixture}` : "";
  if (pathname === "/") return <main>{children}</main>;
  return (
    <div className="flex min-h-full flex-col">
      {demo ? (
        <div className="bg-amber-400 px-4 py-1 text-center text-xs font-semibold tracking-wide text-amber-950">
          DEMO DATA: fixtures, not a real account{fixture ? ` (fixture=${fixture})` : ""}
        </div>
      ) : null}
      <header className="border-b">
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-4 px-4 py-3 text-sm">
          <span className="font-semibold">Recoup</span>
          {NAV.map(([href, label]) => (
            <Link
              key={href}
              href={`${href}${q}`}
              className={pathname === href ? "font-medium underline" : "text-muted-foreground hover:text-foreground"}
            >
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6">{children}</main>
    </div>
  );
}
