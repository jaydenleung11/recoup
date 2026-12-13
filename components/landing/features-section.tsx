"use client";

import { useInView } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { findingFor, getInvoice, SCENARIOS, usd } from "./audit-demo-data";
import { usePrefersReducedMotion } from "./use-reduced-motion";
import styles from "./features-section.module.css";

// Both the chart and its links use the invoice order, including only the second amenity fee.
const charges = getInvoice("issues").lines.flatMap((item) => {
  const flag = findingFor("issues", item);
  return flag ? [{ item, flag }] : [];
});
const total = usd(SCENARIOS.issues.audit.totalPotential);

export function FeaturesSection({ inspect }: { inspect: (line: string) => void }) {
  const reduced = usePrefersReducedMotion();
  const heading = useRef<HTMLHeadingElement>(null);
  const breakdown = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const showTitle = useInView(heading, { once: true });
  const showCharges = useInView(breakdown, { once: true, amount: 0.5 });
  const showRows = useInView(list, { once: true, amount: 0.08 });
  const [hovered, setHovered] = useState<number>();
  const [focused, setFocused] = useState<number>();
  const active = hovered ?? focused ?? 0;
  const { item, flag } = charges[active];

  return (
    <section
      id="features"
      aria-labelledby="features-title"
      className={cn("relative border-b border-white/15 py-16 lg:py-28", !reduced && styles.motion)}
    >
      <div className="mx-auto grid max-w-[1400px] gap-10 px-5 sm:px-8 lg:grid-cols-12 lg:px-12">
        <div className="min-w-0 lg:col-span-5">
          <span className="mb-5 inline-flex items-center gap-3 font-mono text-sm text-muted-foreground">
            <span className="h-px w-12 bg-foreground/30" /> What we check
          </span>
          <h2
            id="features-title"
            ref={heading}
            className={cn(
              "font-display text-5xl leading-[.95] tracking-tight md:text-7xl lg:text-[clamp(4rem,6vw,6rem)]",
              !reduced && showTitle && styles.title,
            )}
          >
            Charges,
            <br />
            <span className="text-muted-foreground">with context.</span>
          </h2>
          <p className="mt-6 max-w-sm text-lg text-muted-foreground">
            Pick a December charge to see why it was flagged and what to ask.
          </p>

          <figure
            ref={breakdown}
            className={cn("mt-8 max-w-md lg:mr-6 lg:mt-10", !reduced && showCharges && styles.reveal)}
          >
            <figcaption className="mb-4 flex items-baseline justify-between gap-2 text-sm sm:text-base">
              <span key={item.id} className={styles.change}>
                {item.description}
              </span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground sm:text-sm">
                <span className="text-[#eca8d6]">{usd(flag.recoverable)}</span>{" "}
                <span id="features-total">of {total} flagged</span>
              </span>
            </figcaption>
            <div className="flex items-start gap-1" aria-hidden="true">
              {charges.map(({ item, flag }, index) => (
                <div
                  key={item.id}
                  className={styles.piece}
                  data-active={index === active}
                  style={{ flex: flag.recoverable.cents, animationDelay: `${index * 85}ms` }}
                >
                  <div className={styles.bar} />
                  <span className="mt-2 block text-center font-mono text-xs">{usd(flag.recoverable)}</span>
                </div>
              ))}
            </div>
          </figure>
        </div>

        <div
          ref={list}
          className={cn("self-center border-t border-white/20 lg:col-span-7", !reduced && showRows && styles.reveal)}
        >
          {charges.map(({ item, flag }, index) => (
            <a
              key={item.id}
              href="#demo"
              aria-describedby="features-total"
              onClick={() => inspect(item.id)}
              onMouseEnter={() => setHovered(index)}
              onMouseLeave={() => setHovered(undefined)}
              onFocus={() => {
                setHovered(undefined);
                setFocused(index);
              }}
              onBlur={() => setFocused(undefined)}
              style={{ animationDelay: `${index * 85}ms` }}
              className={cn(
                styles.line,
                "flex items-center gap-3 border-b border-white/20 py-5 hover:bg-[#eca8d6]/5 focus-visible:bg-white/5 sm:gap-6",
              )}
            >
              <span className="text-lg leading-tight sm:text-2xl">{flag.title}</span>
              <span className="ml-auto font-mono text-sm text-[#eca8d6] sm:text-base">+{usd(flag.recoverable)}</span>
              <ArrowUpRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
