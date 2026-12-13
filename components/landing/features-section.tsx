"use client";

import { useEffect, useRef, useState } from "react";
import { SpotlightCard } from "./spotlight-card";

const checks = [
  { title: "Rent mismatch", description: "Compare the rent on your statement with the amount in your lease." },
  { title: "Duplicate charges", description: "Spot a charge that appears more than once in the same billing period." },
  {
    title: "Late fees on on-time payments",
    description: "Check a late fee against the payment date shown in your records.",
  },
  { title: "Unexplained fees", description: "Highlight fees that are not clearly accounted for in your lease." },
  { title: "Missing concessions", description: "Check whether a listed concession appears in the charges you paid." },
  {
    title: "Unusual utility charges",
    description: "Flag utility charges that differ from the amounts or terms in your records.",
  },
];

export function FeaturesSection() {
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
    <section id="features" ref={sectionRef} className="relative overflow-hidden py-24 lg:py-32">
      <div className="mx-auto max-w-[1400px] px-6 lg:px-12">
        <div className="relative mb-16 lg:mb-24">
          <div className="grid items-end gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <span className="mb-6 inline-flex items-center gap-3 text-sm font-mono text-muted-foreground">
                <span className="h-px w-12 bg-foreground/30" />
                What we check
              </span>
              <h2
                className={`text-balance text-5xl tracking-tight leading-[0.95] font-display md:text-7xl lg:text-[104px] transition-all duration-1000 ${isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"}`}
              >
                Charges,
                <br />
                <span className="text-muted-foreground">with context.</span>
              </h2>
            </div>
            <div className="lg:col-span-5 lg:pb-2">
              <p
                className={`max-w-lg text-lg text-muted-foreground leading-relaxed transition-all duration-1000 delay-200 ${isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"}`}
              >
                Recoup compares the charges in your housing records with what your lease says, then shows you the
                evidence to review.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {checks.map((check, index) => (
            <SpotlightCard
              key={check.title}
              className={`group min-h-52 border border-foreground/10 bg-foreground/[0.02] p-7 transition-all duration-700 hover:border-foreground/30 hover:bg-foreground/[0.035] lg:p-8 ${isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"}`}
              style={{ transitionDelay: `${index * 70}ms` }}
            >
              <span className="mb-8 block h-px w-10 bg-foreground/30 transition-all duration-500 group-hover:w-16" />
              <h3 className="mb-3 text-2xl font-display tracking-tight">{check.title}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{check.description}</p>
            </SpotlightCard>
          ))}
        </div>
      </div>
    </section>
  );
}
