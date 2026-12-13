"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export function TestimonialsSection() {
  const [isVisible, setIsVisible] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setIsVisible(true);
      },
      { threshold: 0.1 },
    );
    if (sectionRef.current) observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      id="clean"
      ref={sectionRef}
      className="relative overflow-hidden bg-foreground py-24 text-background lg:py-32"
    >
      <div className="relative z-10 mx-auto max-w-[1400px] px-6 lg:px-12">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-20">
          <div className="lg:col-span-7">
            <span className="mb-5 inline-flex items-center gap-3 text-sm font-mono text-background/45">
              <span className="h-px w-12 bg-background/25" />
              Clear results, either way
            </span>
            <h2
              className={`text-balance text-4xl font-display tracking-tight leading-[1.1] transition-all duration-1000 lg:text-6xl ${isVisible ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"}`}
            >
              Nothing wrong? <span className="text-background/45">We&apos;ll tell you that too.</span>
            </h2>
          </div>
          <div
            className={`lg:col-span-5 transition-all duration-1000 delay-200 ${isVisible ? "opacity-100" : "opacity-0"}`}
          >
            <p className="max-w-lg text-lg leading-relaxed text-background/65">
              See a December invoice where all four charges match, down to the last dollar.
            </p>
            <Link
              prefetch={false}
              href="/dashboard?fixture=clean"
              className="group mt-8 inline-flex items-center gap-2 border-b border-background/40 pb-1 text-sm text-background transition-colors hover:border-background"
            >
              See a clean result
              <ArrowUpRight
                className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
