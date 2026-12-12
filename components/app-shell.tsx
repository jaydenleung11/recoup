"use client";
import Link from "next/link";
import { useEffects } from "./appearance";
import { QuickSwitch } from "./quick-switch";
import { ScrollGuide } from "./scroll-guide";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import {
  Menu,
  X,
  Settings2,
  Layers,
  Sparkles,
  LayoutGrid,
  MessagesSquare,
  ChartNoAxesCombined,
  FileClock,
} from "lucide-react";

const DemoContext = createContext(true);
export const useDemo = () => useContext(DemoContext);
export function BrandMark() {
  return (
    <svg width="34" height="34" viewBox="0 0 36 36" fill="var(--pink)" aria-hidden="true">
      <path d="M2 12 18 3l16 9-16 9z" />
      <path d="M2 18.5l4.1-2.3L18 22.9l11.9-6.7 4.1 2.3-16 9z" />
      <path d="M2 25l4.1-2.3L18 29.4l11.9-6.7L34 25l-16 9z" />
    </svg>
  );
}
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="Recoup home">
      <BrandMark />
      Recoup
    </Link>
  );
}
const nav = [
  ["/dashboard", "Overview", LayoutGrid],
  ["/inquiries", "Inquiries", MessagesSquare],
  ["/market", "Market", ChartNoAxesCombined],
  ["/renewal", "Renewal", FileClock],
  ["/connect", "Data sources", Layers],
  ["/upgrade", "Premium", Sparkles],
  ["/settings", "Settings", Settings2],
] as const;
export function AppShell({ children, demo }: { children: ReactNode; demo: boolean }) {
  useEffects();
  const path = usePathname(),
    query = useSearchParams();
  const f = query.get("fixture");
  const q = f === "clean" || f === "issues" ? "?fixture=" + f : "";
  const [open, setOpen] = useState(false);
  if (path === "/")
    return (
      <main>
        {children}
        <ScrollGuide home />
      </main>
    );
  return (
    <DemoContext.Provider value={demo}>
      <div className="workspace">
        <header className="appbar">
          <div>
            <Brand />
            <button
              className="appmenu"
              aria-label="Toggle navigation"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {open ? <X /> : <Menu />}
            </button>
            <nav data-open={open} aria-label="Application">
              {nav.map(([href, title, Icon]) => (
                <Link
                  key={href}
                  onClick={() => setOpen(false)}
                  aria-current={
                    path.startsWith(href) || (href === "/dashboard" && path.startsWith("/findings"))
                      ? "page"
                      : undefined
                  }
                  href={href + q}
                >
                  <Icon size={16} />
                  {title}
                </Link>
              ))}
            </nav>
            {demo && (
              <Link href={"/settings" + q} className="chip demochip" onClick={() => setOpen(false)}>
                DEMO DATA
              </Link>
            )}
            <QuickSwitch key={path + q} pages={nav} onOpen={() => setOpen(false)} />
          </div>
        </header>
        <main key={path + q} className="workpage">
          {children}
        </main>
        <ScrollGuide key={"guide" + path + q} />
      </div>
    </DemoContext.Provider>
  );
}
