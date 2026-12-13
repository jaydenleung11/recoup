"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toggleMotion, usePrefersReducedMotion, useSystemReducedMotion } from "./use-reduced-motion";
import { Menu, X, CirclePause, CirclePlay } from "lucide-react";

const navLinks = [
  { name: "How it works", href: "#agent" },
  { name: "Try it", href: "#demo" },
  { name: "What we check", href: "#features" },
  { name: "Clean result", href: "#clean" },
  { name: "Pricing", href: "#pricing" },
  { name: "FAQ", href: "#faq" },
];

export function Navigation() {
  const reduced = usePrefersReducedMotion();
  const systemReduced = useSystemReducedMotion();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 20);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsMobileMenuOpen(false);
      document.querySelector<HTMLButtonElement>('[aria-controls="mobile-navigation"]')?.focus();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [isMobileMenuOpen]);

  // Highlight the link for the section that is currently crossing the middle of the viewport.
  useEffect(() => {
    const sections = navLinks
      .map((link) => document.getElementById(link.href.slice(1)))
      .filter((el): el is HTMLElement => el !== null);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveId(entry.target.id);
          else setActiveId((current) => (current === entry.target.id ? null : current));
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  return (
    <header
      className={`fixed z-50 transition-all duration-500 ${
        isScrolled ? "top-4 left-4 right-4" : "top-0 left-0 right-0"
      }`}
    >
      <nav
        aria-label="Main navigation"
        className={`relative z-50 mx-auto transition-all duration-500 ${
          isScrolled || isMobileMenuOpen
            ? "bg-background/90 backdrop-blur-xl border border-foreground/10 rounded-2xl shadow-lg max-w-[1200px]"
            : "bg-transparent max-w-[1400px]"
        }`}
      >
        <div
          className={`flex items-center justify-between transition-all duration-500 px-6 lg:px-8 ${isScrolled ? "h-14" : "h-20"}`}
        >
          <a
            onClick={() => setIsMobileMenuOpen(false)}
            href="#top"
            className="flex items-center gap-2"
            aria-label="Recoup home"
          >
            <span
              className={`font-display tracking-tight transition-all duration-500 ${isScrolled ? "text-xl text-foreground" : "text-2xl text-white"}`}
            >
              Recoup
            </span>
          </a>

          <div className="hidden lg:flex items-center gap-5 xl:gap-8">
            {navLinks.map((link) => (
              <a
                key={link.name}
                href={link.href}
                aria-current={activeId === link.href.slice(1) ? "location" : undefined}
                className={`text-sm transition-colors duration-300 relative group ${
                  activeId === link.href.slice(1)
                    ? isScrolled
                      ? "text-foreground"
                      : "text-white"
                    : isScrolled
                      ? "text-foreground/70 hover:text-foreground"
                      : "text-white/70 hover:text-white"
                }`}
              >
                {link.name}
                <span
                  className={`absolute -bottom-1 left-0 h-px transition-all duration-300 group-hover:w-full ${activeId === link.href.slice(1) ? "w-full" : "w-0"} ${isScrolled ? "bg-foreground" : "bg-white"}`}
                />
              </a>
            ))}
          </div>

          <div className="flex items-center gap-1 lg:gap-2">
            {!systemReduced && (
              <button
                type="button"
                aria-label={reduced ? "Enable motion" : "Disable motion"}
                title={reduced ? "Enable motion" : "Disable motion"}
                className="group grid size-11 place-items-center rounded-full text-white/80 hover:bg-white/10 hover:text-[#eca8d6]"
                onClick={toggleMotion}
              >
                {reduced ? (
                  <CirclePlay aria-hidden className="size-[17px]" />
                ) : (
                  <CirclePause aria-hidden className="size-[18px]" />
                )}
              </button>
            )}
            <div className="hidden lg:flex items-center gap-3">
              <Link
                prefetch={false}
                href="/login"
                className={cn(
                  buttonVariants({ size: "sm", variant: "outline" }),
                  "rounded-full px-5 transition-all duration-500",
                  isScrolled
                    ? "border-foreground/20 bg-transparent text-foreground hover:bg-foreground/5"
                    : "border-white/30 bg-white/5 text-white hover:bg-white/10 hover:text-white",
                )}
              >
                Log in
              </Link>
              <Link
                prefetch={false}
                href="/dashboard?fixture=issues"
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "rounded-full transition-all duration-500",
                  isScrolled
                    ? "h-8 bg-foreground px-4 text-xs text-background hover:bg-foreground/90"
                    : "bg-white px-5 text-black hover:bg-white/90",
                )}
              >
                Open demo app
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setIsMobileMenuOpen((open) => !open)}
              className={`lg:hidden p-2 min-h-11 min-w-11 transition-colors duration-500 ${isScrolled || isMobileMenuOpen ? "text-foreground" : "text-white"}`}
              aria-label={isMobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={isMobileMenuOpen}
              aria-controls="mobile-navigation"
            >
              {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </nav>

      <div
        id="mobile-navigation"
        className={`lg:hidden fixed inset-0 bg-background z-40 transition-all duration-500 ${isMobileMenuOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}`}
        style={{ top: 0 }}
        aria-hidden={!isMobileMenuOpen}
      >
        <div className="flex flex-col h-full px-8 pt-28 pb-8">
          <div className="flex-1 flex flex-col justify-center gap-5 overflow-y-auto">
            {navLinks.map((link, index) => (
              <a
                key={link.name}
                href={link.href}
                onClick={() => setIsMobileMenuOpen(false)}
                tabIndex={isMobileMenuOpen ? 0 : -1}
                className={`text-3xl font-display text-foreground hover:text-muted-foreground transition-all duration-500 ${isMobileMenuOpen ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"}`}
                style={{ transitionDelay: isMobileMenuOpen ? `${index * 75}ms` : "0ms" }}
              >
                {link.name}
              </a>
            ))}
          </div>
          <div
            className={`pt-8 border-t border-foreground/10 transition-all duration-500 ${isMobileMenuOpen ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"}`}
          >
            <div className="flex flex-col gap-3">
              <Link
                prefetch={false}
                href="/login"
                onClick={() => setIsMobileMenuOpen(false)}
                tabIndex={isMobileMenuOpen ? 0 : -1}
                className={cn(buttonVariants({ variant: "outline" }), "h-14 w-full rounded-full text-base")}
              >
                Log in
              </Link>
              <Link
                prefetch={false}
                href="/dashboard?fixture=issues"
                onClick={() => setIsMobileMenuOpen(false)}
                tabIndex={isMobileMenuOpen ? 0 : -1}
                className={cn(buttonVariants(), "h-14 w-full rounded-full text-base")}
              >
                Open demo app
              </Link>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
