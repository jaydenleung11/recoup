"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function HeroSection() {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setIsVisible(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Gentle 3D tilt that follows the pointer. Fine pointers only, and never when motion is reduced.
  const stage = useRef<HTMLElement>(null);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stage.current;
    const target = card.current;
    if (!el || !target) return;
    const motionOk = window.matchMedia(
      "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
    );
    if (!motionOk.matches) return;
    const onMove = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width - 0.5;
      const y = (event.clientY - box.top) / box.height - 0.5;
      target.style.setProperty("--ry", `${(x * 7).toFixed(2)}deg`);
      target.style.setProperty("--rx", `${(-y * 7).toFixed(2)}deg`);
    };
    const onLeave = () => {
      target.style.setProperty("--ry", "0deg");
      target.style.setProperty("--rx", "0deg");
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <section
      ref={stage}
      id="top"
      className="relative min-h-screen flex flex-col justify-center overflow-hidden bg-black text-white"
    >
      <div className="absolute inset-0 z-0" aria-hidden="true">
        <Image
          src="/images/bridge.png"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-center opacity-70"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/65 to-black/30" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/75" />
        <div className="absolute inset-0 opacity-15">
          {[...Array(8)].map((_, index) => (
            <div
              key={`h-${index}`}
              className="absolute h-px bg-white/10 left-0 right-0"
              style={{ top: `${12.5 * (index + 1)}%` }}
            />
          ))}
          {[...Array(12)].map((_, index) => (
            <div
              key={`v-${index}`}
              className="absolute w-px bg-white/10 top-0 bottom-0"
              style={{ left: `${(100 / 12) * (index + 1)}%` }}
            />
          ))}
        </div>
      </div>

      <div className="relative z-10 w-full max-w-[1400px] mx-auto px-6 lg:px-12 pt-32 pb-20 lg:py-36">
        <div className="grid lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          <div className="lg:col-span-6">
            <div
              className={`mb-8 transition-all duration-700 ${isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"}`}
            >
              <span className="inline-flex items-center gap-3 text-sm font-mono text-white/60">
                <span className="w-8 h-px bg-white/30" />A clearer look at your rent
              </span>
            </div>

            <h1
              className={`text-balance text-left text-[clamp(2.8rem,6vw,6.5rem)] font-display leading-[0.94] tracking-tight text-white transition-all duration-1000 ${isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"}`}
            >
              Paying rent is automated. Checking it should be too.
            </h1>
            <p
              className={`mt-8 max-w-xl text-lg md:text-xl text-white/65 leading-relaxed transition-all duration-1000 delay-100 ${isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"}`}
            >
              Recoup checks housing charges against your lease, shows the evidence behind potential discrepancies, and
              leaves every next step in your hands.
            </p>

            <div
              className={`mt-10 flex flex-col sm:flex-row items-start gap-4 transition-all duration-700 delay-200 ${isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"}`}
            >
              <a
                href="#demo"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "group h-14 rounded-full bg-white px-7 text-base text-black hover:bg-white/90",
                )}
              >
                Run a sample audit
                <ArrowDown data-icon="inline-end" className="transition-transform group-hover:translate-y-0.5" />
              </a>
              <Link
                href="/dashboard?fixture=issues"
                className={cn(
                  buttonVariants({ size: "lg", variant: "outline" }),
                  "group h-14 rounded-full border-white/25 bg-white/5 px-7 text-base text-white hover:bg-white/10 hover:text-white",
                )}
              >
                Open the demo app
                <ArrowUpRight
                  data-icon="inline-end"
                  className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                />
              </Link>
            </div>
          </div>

          <div
            className={`lg:col-span-6 transition-all duration-1000 delay-200 ${isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"}`}
          >
            <div
              ref={card}
              className="recoup-tilt relative mx-auto w-full max-w-xl overflow-hidden border border-white/20 bg-background/95 text-foreground shadow-2xl backdrop-blur-md"
            >
              <span aria-hidden="true" className="recoup-scan pointer-events-none absolute inset-x-0 top-0 z-10 h-16" />
              <div className="flex items-center justify-between gap-4 border-b border-foreground/10 px-5 py-4 sm:px-7">
                <span className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
                  Sample finding
                </span>
                <Badge variant="secondary" className="rounded-full">
                  High confidence
                </Badge>
              </div>
              <div className="px-5 py-6 sm:px-7 sm:py-8">
                <div className="mb-5 flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="inline-flex size-6 items-center justify-center rounded-full bg-foreground/5">
                    <Check className="size-3.5" />
                  </span>
                  Lease comparison
                </div>
                <h2 className="text-balance text-2xl sm:text-3xl font-display tracking-tight leading-tight">
                  December rent is $100 above your lease amount
                </h2>
                <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-4">
                  <div className="border border-foreground/10 bg-foreground/[0.025] p-4 sm:p-5">
                    <span className="block text-xs font-mono text-muted-foreground">LEASE · SECTION 3.1</span>
                    <span className="mt-3 block text-2xl sm:text-3xl font-display">$2,500</span>
                  </div>
                  <div className="border border-foreground/10 bg-foreground/[0.025] p-4 sm:p-5">
                    <span className="block text-xs font-mono text-muted-foreground">DECEMBER INVOICE</span>
                    <span className="mt-3 flex items-center gap-3 text-2xl sm:text-3xl font-display">
                      $2,600
                      <span className="recoup-pop rounded-full bg-[#eca8d6] px-2.5 py-0.5 font-mono text-xs text-black">
                        <span className="sr-only">Difference of </span>+$100
                      </span>
                    </span>
                  </div>
                </div>
                <p className="mt-5 border-l-2 border-foreground/20 pl-4 text-sm text-muted-foreground leading-relaxed">
                  A potential discrepancy to review. No inquiry is sent unless you approve it.
                </p>
              </div>
            </div>
            <div className="mt-5 hidden items-center justify-end gap-2 text-xs font-mono text-white/40 sm:flex">
              <ArrowDown className="size-3.5" />
              Example for illustration
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
