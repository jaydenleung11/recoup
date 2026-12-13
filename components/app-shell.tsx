"use client";
// App chrome for signed-in screens: top navigation and sign-out.
// The landing page ("/") and sign-in ("/login") are full-bleed and render without any of this.
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { LogOutIcon } from "lucide-react";
import { signOut } from "@/app/login/actions";
import { AppLink } from "@/components/app-link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  ["/dashboard", "Dashboard"],
  ["/inquiries", "Inquiries"],
  ["/market", "Market"],
  ["/renewal", "Renewal"],
  ["/settings", "Settings"],
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/" || pathname === "/login") return <>{children}</>;

  const items = NAV.map(([href, label]) => {
    const active =
      pathname === href ||
      pathname.startsWith(`${href}/`) ||
      (href === "/dashboard" && pathname.startsWith("/findings/"));
    return (
      <AppLink
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "shrink-0 rounded-full px-3 py-1.5 text-sm transition-colors max-md:flex max-md:min-h-11 max-md:items-center max-md:px-1.5 max-md:text-[13px] max-[370px]:px-0.5 max-[370px]:text-xs",
          active ? "bg-foreground/5 font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
        )}
      >
        {label}
      </AppLink>
    );
  });

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-40 border-b border-foreground/10 bg-background/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link prefetch={false} href="/" className="font-display text-2xl tracking-tight" aria-label="Recoup home">
            Recoup
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
            {items}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <AppLink
              href="/upgrade"
              className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-full px-4")}
            >
              Premium
            </AppLink>
            <form action={signOut}>
              <button
                type="submit"
                className={cn(
                  buttonVariants({ size: "sm", variant: "ghost" }),
                  "rounded-full px-3 text-muted-foreground",
                )}
              >
                <LogOutIcon data-icon="inline-start" aria-hidden="true" />
                Sign out
              </button>
            </form>
          </div>
        </div>
        <nav aria-label="Main" className="flex justify-between overflow-x-auto px-2 pb-1 md:hidden">
          {items}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">{children}</main>
      <footer className="border-t border-foreground/10">
        <p className="mx-auto max-w-6xl px-4 py-6 text-xs text-muted-foreground sm:px-6">
          Recoup flags potential discrepancies. It is not legal advice. Nothing is sent without your approval.
        </p>
      </footer>
    </div>
  );
}
