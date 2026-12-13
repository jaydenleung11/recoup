"use client";

import { Fragment, useEffect, useRef, type Ref } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowDownRight, ArrowUpRight, BookOpen, FileText, ScanLine } from "lucide-react";
import { getRent, usd } from "./audit-demo-data";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "./use-reduced-motion";
import effects from "./hero-effects.module.css";

const headline = "Paying rent is automated. Checking it should be too.";
const strands = [
  { path: "M605 505 Q690 425 900 483 Q1170 515 1380 552 Q1640 560 1808 775", color: "#ffd5ae" },
  { path: "M798 619 C1000 478 1220 550 1310 576 Q1600 592 1815 478", color: "#f8b1d8" },
  { path: "M809 950 C1070 760 1340 608 1630 763 L1848 953", color: "#ffdebb" },
];

// Fixed origins and phases keep the server and browser compositions identical.
const blossoms = Array.from({ length: 38 }, (_, i) => ({
  x: 90 + ((i * 719) % 2200),
  y: 130 + ((i * 241) % 830),
  size: 0.4 + ((i * 7) % 11) / 10,
  delay: -((i * 31) % 137) / 10,
}));

function BridgeLights({ petals }: { petals: Ref<SVGGElement> }) {
  return (
    <svg
      className={cn(effects.sparks, "absolute inset-0 h-full w-full")}
      viewBox="0 0 2496 1664"
      preserveAspectRatio="xMidYMid slice"
    >
      {strands.map(({ path, color }, index) => (
        <g key={path} fill={color}>
          {[0, 1, 2].map((phase) => (
            <g
              key={phase}
              className={effects.ember}
              style={{
                offsetPath: `path("${path}")`,
                animationDelay: `${-phase * 2.1 - index * 0.85}s`,
                animationDuration: `${6.7 + index * 0.84}s`,
                animationDirection: index === 1 ? "reverse" : "normal",
              }}
            >
              <ellipse rx="26" ry="6" opacity=".12" />
              <ellipse rx="12" ry="3" opacity=".45" />
              <circle r="3.6" fill="#fff6ed" />
            </g>
          ))}
        </g>
      ))}
      <g ref={petals} className={effects.petals}>
        {blossoms.map(({ x, y, size, delay }, i) => (
          <g key={x} transform={`translate(${x} ${y}) scale(${size})`} opacity={i % 3 ? 0.82 : 0.55}>
            <g className={effects.petal} style={{ animationDelay: `${delay}s`, animationDuration: `${9 + (i % 6)}s` }}>
              <path
                fill={i % 4 ? "#ff9dd0" : "#ffd5ae"}
                d="M-10 1Q-4 -9 8 -5L6 -2 10 0Q5 8 -10 1"
                style={{ animationDelay: `${delay}s` }}
              />
            </g>
          </g>
        ))}
      </g>
    </svg>
  );
}

export function HeroSection({ play, inspect }: { play: () => void; inspect: () => void }) {
  const { invoice, line, source, leaseAmount, finding } = getRent("issues");
  const difference = usd(finding!.recoverable);
  const reduced = usePrefersReducedMotion();
  const stage = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const petalLayer = useRef<SVGGElement>(null);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = stage.current;
    const target = card.current;
    const background = scene.current;
    const petals = petalLayer.current;
    if (!el || !target || !background || !petals || reduced) return;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    let x = 0;
    let y = 0;
    let visible = true;
    let frame = 0;

    const render = () => {
      frame = 0;
      const depth = Math.max(0, -el.getBoundingClientRect().top);
      background.style.transform = `translate3d(${-x * 26}px, ${depth * 0.13 - y * 20}px, 0)`;
      petals.style.transform = `translate3d(${x * 126}px, ${y * 94 - depth * 0.14}px, 0)`;
      target.style.setProperty("--ry", `${x * 7}deg`);
      target.style.setProperty("--rx", `${-y * 7}deg`);
    };

    const schedule = () => {
      if (visible && !frame) frame = requestAnimationFrame(render);
    };
    const onMove = (event: PointerEvent) => {
      if (!finePointer.matches) return;
      const box = el.getBoundingClientRect();
      x = (event.clientX - box.left) / box.width - 0.5;
      y = (event.clientY - box.top) / box.height - 0.5;
      schedule();
    };
    const onLeave = () => {
      x = y = 0;
      schedule();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      background.toggleAttribute("data-hidden", !visible);
      schedule();
    });
    observer.observe(el);
    window.addEventListener("scroll", schedule, { passive: true });
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      background.style.removeProperty("transform");
      petals.style.removeProperty("transform");
      target.style.removeProperty("--ry");
      target.style.removeProperty("--rx");
    };
  }, [reduced]);

  return (
    <section
      ref={stage}
      id="top"
      className="relative min-h-screen flex flex-col justify-center overflow-hidden bg-black text-white"
    >
      <div className="absolute inset-0 z-0" aria-hidden="true">
        <div ref={scene} className={cn(effects.scene, "absolute inset-0")}>
          <Image
            src="/images/bridge.png"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-center opacity-90"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/50 to-black/20" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/60" />
          {/* Paths follow the three strands in the original bridge artwork. */}
          <svg
            className="bridge-strands absolute inset-0 h-full w-full"
            viewBox="0 0 2496 1664"
            preserveAspectRatio="xMidYMid slice"
            fill="none"
            strokeLinecap="round"
          >
            {strands.map(({ path, color }) => (
              <path key={path} pathLength="1" d={path} stroke={color} />
            ))}
          </svg>
          <BridgeLights petals={petalLayer} />
        </div>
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

      <div className="relative z-10 w-full max-w-[1400px] mx-auto px-5 sm:px-8 lg:px-12 pt-24 sm:pt-28 pb-12 sm:pb-20 lg:py-32">
        <div className="grid lg:grid-cols-12 gap-7 sm:gap-10 lg:gap-10 items-center">
          <div className="lg:col-span-6">
            <div className={cn(effects.intro, "mb-4 sm:mb-8")}>
              <span className="inline-flex items-center gap-3 text-sm font-mono text-white/75">
                <span className="w-8 h-px bg-white/30" />A clearer look at your rent
              </span>
            </div>

            <h1 className="text-balance text-left text-[clamp(2.8rem,6vw,6.5rem)] font-display leading-[0.94] tracking-tight text-white">
              {headline.split(" ").map((word, index) => (
                <Fragment key={word}>
                  {index > 0 && " "}
                  <span className={effects.word} style={{ animationDelay: `${65 + index * 42}ms` }}>
                    {word}
                  </span>
                </Fragment>
              ))}
            </h1>
            <p
              className={cn(
                effects.summary,
                "mt-5 max-w-lg text-base sm:mt-8 sm:text-lg md:text-xl text-white/75 leading-relaxed",
              )}
            >
              Recoup checks each charge against your lease and shows you exactly what to ask your property manager.
            </p>

            <div className={cn(effects.actions, "mt-6 flex flex-wrap items-start gap-2 sm:mt-10 sm:gap-4")}>
              <a
                href="#demo"
                onClick={play}
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "group h-12 sm:h-14 rounded-full max-sm:text-sm max-sm:px-3 max-sm:gap-1 max-sm:[&_svg]:size-3.5 max-[365px]:w-full bg-white px-7 text-base text-black hover:bg-white/90",
                )}
              >
                Run a sample audit
                <ArrowDown data-icon="inline-end" className="transition-transform group-hover:translate-y-0.5" />
              </a>
              <Link
                href="/dashboard?fixture=issues"
                prefetch={false}
                className={cn(
                  buttonVariants({ size: "lg", variant: "outline" }),
                  "group h-12 sm:h-14 rounded-full max-sm:text-sm max-sm:px-3 max-sm:gap-1 max-sm:[&_svg]:size-3.5 max-[365px]:w-full border-white/25 bg-white/5 px-7 text-base text-white hover:bg-white/10 hover:text-white",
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

          <div className={cn(effects.sample, "lg:col-span-6")}>
            <div ref={card} className="recoup-tilt mx-auto w-full max-w-xl">
              <article
                aria-label="Sample invoice comparison"
                className="border border-white/20 bg-black/90 shadow-2xl backdrop-blur-md"
              >
                <div className="flex items-center justify-between gap-2 border-b border-white/15 px-4 py-3 sm:px-7 sm:py-4">
                  <span className="flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[.14em] max-[360px]:tracking-normal text-white/70 sm:text-xs">
                    <ScanLine className="size-4 text-[#eca8d6]" aria-hidden />
                    Sample finding
                  </span>
                  <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-xs max-[360px]:text-[10px] text-white/85">
                    High confidence
                  </span>
                </div>
                <div className="px-4 pt-5 pb-3 sm:px-7 sm:pt-7 sm:pb-5">
                  <h2 className="max-w-[24ch] text-balance text-[22px] leading-[1.16] tracking-tight text-white sm:text-[32px]">
                    December rent is {difference} above your lease amount
                  </h2>
                  <div className={cn(effects.evidence, "mt-5 grid grid-cols-2 gap-2 sm:mt-7 sm:gap-3")}>
                    <a
                      href="#demo"
                      onClick={inspect}
                      aria-label={`Inspect lease, ${usd(leaseAmount)} base rent, ${source.section} page ${source.page}`}
                      className="hero-source group"
                    >
                      <span>
                        <BookOpen aria-hidden />
                        Lease
                      </span>
                      <strong>{usd(leaseAmount)}</strong>
                      <small>
                        {source.section} · p. {source.page}
                      </small>
                    </a>
                    <a
                      href="#demo"
                      onClick={inspect}
                      aria-label={`Inspect invoice, ${usd(line.amount)} ${line.description}, ${invoice.source.doc}`}
                      className="hero-source hero-invoice group"
                    >
                      <span>
                        <FileText aria-hidden />
                        Invoice
                      </span>
                      <strong>{usd(line.amount)}</strong>
                      <small>
                        {line.description}
                        <span className="max-[361px]:hidden"> · Dec 2026</span>
                      </small>
                      <i className="row-scan" aria-hidden />
                    </a>
                  </div>
                  <a
                    className="group mt-3 flex min-h-12 max-[361px]:text-xs items-center gap-2 text-sm font-medium transition-colors hover:text-[#eca8d6] sm:mt-5 sm:gap-3 sm:text-base"
                    href="#demo"
                    onClick={inspect}
                  >
                    <span
                      className="recoup-pop rounded-full bg-[#eca8d6] px-2 py-1 font-mono text-xs font-medium text-black sm:px-3"
                      aria-hidden
                    >
                      +{difference}
                    </span>
                    Inspect the {difference} difference
                    <ArrowDownRight
                      className="ml-auto size-5 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:translate-y-0.5"
                      aria-hidden
                    />
                  </a>
                </div>
              </article>
              <div className="mt-4 hidden items-center justify-end gap-2 font-mono text-xs text-white/60 sm:flex">
                December 2026 · Sample invoice
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
