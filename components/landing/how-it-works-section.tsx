"use client";

import { useEffect, useRef, useState } from "react";
import { SpotlightCard } from "./spotlight-card";

const steps = [
  { number: "01", title: "Connect or upload", description: "Connect your account or upload your lease and invoices." },
  {
    number: "02",
    title: "Check every charge",
    description: "Each charge is checked against the terms and amounts in your lease.",
  },
  {
    number: "03",
    title: "Review and approve",
    description: "You review the evidence and approve an inquiry before anything is sent.",
  },
];

export function HowItWorksSection() {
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
      id="how-it-works"
      ref={sectionRef}
      className="relative overflow-hidden bg-[oklch(0.09_0.01_260)] py-24 text-white lg:py-32"
    >
      <div className="relative z-10 mx-auto max-w-[1400px] px-6 lg:px-12">
        <div className="mb-14 grid items-end gap-8 lg:mb-20 lg:grid-cols-2">
          <div>
            <span
              className={`mb-8 inline-flex items-center gap-3 text-sm font-mono text-white/40 transition-all duration-700 ${isVisible ? "opacity-100" : "opacity-0"}`}
            >
              <span className="h-px w-12 bg-white/20" />
              How it works
            </span>
            <h2
              className={`text-balance text-5xl font-display tracking-tight leading-[0.95] transition-all duration-1000 delay-100 md:text-7xl lg:text-[104px] ${isVisible ? "translate-y-0 opacity-100" : "translate-y-12 opacity-0"}`}
            >
              Review it.
              <br />
              <span className="text-white/35">Then decide.</span>
            </h2>
          </div>
          <p
            className={`max-w-lg text-lg leading-relaxed text-white/60 transition-all duration-1000 delay-200 lg:justify-self-end ${isVisible ? "opacity-100" : "opacity-0"}`}
          >
            Your lease and billing records are compared first. You stay in control of every inquiry.
          </p>
        </div>

        <div className="grid gap-3 lg:grid-cols-3">
          {steps.map((step, index) => (
            <SpotlightCard
              key={step.number}
              className={`relative min-h-64 border p-7 transition-all duration-700 lg:p-10 ${index === 0 ? "border-white/55 bg-black" : "border-white/20 bg-black/60"} ${isVisible ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"}`}
              style={{ transitionDelay: `${index * 100}ms` }}
            >
              <div className="mb-10 flex items-center gap-4">
                <span className={`font-display text-4xl ${index === 0 ? "text-[#eca8d6]" : "text-white/30"}`}>
                  {step.number}
                </span>
                <span className="h-px flex-1 bg-white/15" />
              </div>
              <h3 className="mb-4 text-2xl font-display lg:text-3xl">{step.title}</h3>
              <p className="max-w-sm leading-relaxed text-white/60">{step.description}</p>
            </SpotlightCard>
          ))}
        </div>
      </div>
    </section>
  );
}
