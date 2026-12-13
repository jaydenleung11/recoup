"use client";

import { useEffect, useRef, useState } from "react";
import { SpotlightCard } from "./spotlight-card";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

const plans = [
  {
    name: "Free",
    description: "An audit with the evidence behind it.",
    price: "$0",
    cadence: "",
    features: ["Review your housing charges", "See the evidence for each potential discrepancy"],
    cta: "See a demo audit",
    href: "/dashboard?fixture=issues",
    highlight: false,
  },
  {
    name: "Premium",
    description: "More context for what comes next.",
    price: "$4.99",
    cadence: "/month",
    features: ["Market comparison", "Renewal check", "Inquiry follow-ups"],
    cta: "Explore Premium",
    href: "/upgrade",
    highlight: true,
  },
];

export function PricingSection() {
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
    <section id="pricing" ref={sectionRef} className="relative py-24 lg:py-32">
      <div className="mx-auto max-w-[1400px] px-6 lg:px-12">
        <div className="mb-14 grid gap-8 lg:mb-20 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="mb-8 inline-flex items-center gap-3 text-sm font-mono text-muted-foreground">
              <span className="h-px w-12 bg-foreground/30" />
              Pricing
            </span>
            <h2
              className={`text-balance text-5xl font-display tracking-tight leading-[0.9] transition-all duration-1000 md:text-7xl lg:text-[104px] ${isVisible ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"}`}
            >
              Simple by
              <br />
              <span className="text-muted-foreground">design.</span>
            </h2>
          </div>
          <div className="flex items-end lg:col-span-5">
            <p
              className={`max-w-md text-lg leading-relaxed text-muted-foreground transition-all duration-1000 delay-100 ${isVisible ? "opacity-100" : "opacity-0"}`}
            >
              Start with an audit and evidence. Add more context when you need it.
            </p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {plans.map((plan, index) => (
            <SpotlightCard
              key={plan.name}
              className={`relative border transition-all duration-700 ${plan.highlight ? "border-foreground bg-foreground/[0.025]" : "border-foreground/10 bg-background"} ${isVisible ? "translate-y-0 opacity-100" : "translate-y-12 opacity-0"}`}
              style={{ transitionDelay: `${index * 100}ms` }}
            >
              <div className="p-7 sm:p-10 lg:p-12">
                <div className="mb-8 border-b border-foreground/10 pb-8">
                  <span className="font-mono text-xs text-muted-foreground">
                    {plan.highlight ? "OPTIONAL PLAN" : "START HERE"}
                  </span>
                  <h3 className="mt-3 text-3xl font-display lg:text-4xl">{plan.name}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{plan.description}</p>
                </div>

                <div className="mb-8 flex items-baseline gap-2">
                  <span className="font-display text-5xl lg:text-6xl">{plan.price}</span>
                  {plan.cadence && <span className="text-sm text-muted-foreground">{plan.cadence}</span>}
                </div>

                <ul className="mb-10 flex flex-col gap-4">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-3">
                      <Check className="mt-0.5 size-4 shrink-0 text-[#eca8d6]" aria-hidden="true" />
                      <span className="text-sm text-muted-foreground">{feature}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  prefetch={false}
                  href={plan.href}
                  className={`group flex w-full items-center justify-center gap-2 py-4 text-sm font-medium transition-all ${plan.highlight ? "bg-foreground text-background hover:bg-foreground/90" : "border border-foreground/20 text-foreground hover:border-foreground hover:bg-foreground/5"}`}
                >
                  {plan.cta}
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </Link>
              </div>
            </SpotlightCard>
          ))}
        </div>

        <p
          className={`mt-8 text-center text-sm text-muted-foreground transition-opacity duration-1000 delay-300 ${isVisible ? "opacity-100" : "opacity-0"}`}
        >
          No percentage of what you recover.
        </p>
      </div>
    </section>
  );
}
