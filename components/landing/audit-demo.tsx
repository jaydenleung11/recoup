"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { formatPeriod } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { AgentStory } from "./agent-story";
import { FeaturesSection } from "./features-section";
import { HeroSection } from "./hero-section";
import { ChargeHistory, Comparison, DraftReview, Matched, Portal } from "./audit-frames";
import { findingFor, getInvoice, getRent, type Scenario } from "./audit-demo-data";
import { initialAudit, steps, transition, type Action } from "./walkthrough";
import { usePrefersReducedMotion } from "./use-reduced-motion";

const labels = {
  invoice: ["Retrieve invoice", "Invoice"],
  evidence: ["Compare charges", "Compare"],
  history: ["Charge history", "History"],
  review: ["Review draft", "Draft"],
};

export function AuditDemo() {
  const [state, dispatch] = useReducer(transition, initialAudit());
  const { scenario, step, playing, retrieving, period, chargeId } = state;
  const reduced = usePrefersReducedMotion();
  const section = useRef<HTMLElement>(null);
  const rent = getRent(scenario);
  const selected = rent.invoice.lines.find((item) => item.id === chargeId) ?? rent.line;
  const finding = findingFor(scenario, selected);
  const clean = scenario === "clean";

  const [run, setRun] = useState(0);
  const duration = retrieving ? 2850 : step === "invoice" ? 4300 : 6500;
  function start(sample: Scenario, animate: boolean) {
    setRun((n) => n + 1);
    dispatch({ type: "start", scenario: sample, animate: animate && !reduced });
  }

  // Only an explicit Play starts the timer. Any document interaction hands control back to the renter.
  useEffect(() => {
    if (!playing || reduced) return;

    function pause(event: Event) {
      if (
        (event.type === "pointerdown" ||
          (event.type === "keydown" && event instanceof KeyboardEvent && ["Enter", " "].includes(event.key))) &&
        event.target instanceof Element &&
        event.target.closest("[data-playback]")
      )
        return;
      dispatch({ type: "pause" });
    }
    window.addEventListener("pointerdown", pause);
    window.addEventListener("keydown", pause);
    window.addEventListener("wheel", pause, { passive: true });
    window.addEventListener("touchmove", pause, { passive: true });
    document.addEventListener("visibilitychange", pause);
    return () => {
      window.removeEventListener("pointerdown", pause);
      window.removeEventListener("keydown", pause);
      window.removeEventListener("wheel", pause);
      window.removeEventListener("touchmove", pause);
      document.removeEventListener("visibilitychange", pause);
    };
  }, [playing, reduced]);

  function move(action: Action) {
    dispatch(action);
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: "start" });
  }

  return (
    <>
      <HeroSection play={() => start("issues", true)} inspect={() => dispatch({ type: "inspectRent" })} />
      <AgentStory />
      <section
        id="demo"
        ref={section}
        tabIndex={-1}
        aria-labelledby="demo-heading"
        className="relative scroll-mt-20 border-y border-white/15 bg-black outline-none focus-visible:outline-none"
      >
        <div className="relative mx-auto max-w-[1400px] px-4 pt-5 pb-12 sm:px-8 sm:pt-8 sm:pb-16 lg:px-12">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-7 sm:gap-5">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <h2 className="font-display text-3xl tracking-tight sm:text-5xl lg:text-6xl" id="demo-heading">
                Sample audit<span className="text-[#eca8d6]">.</span>
              </h2>
              <span className="hidden border-l border-foreground/25 pl-4 sm:block text-sm text-muted-foreground sm:text-base">
                {formatPeriod(rent.invoice.period)}
              </span>
            </div>
            <fieldset className="inline-flex w-full rounded-full border border-white/20 bg-white/[.03] p-1 text-sm font-medium sm:w-auto">
              <legend className="sr-only">Sample scenario</legend>
              {(["issues", "clean"] as const).map((s) => (
                <label key={s} className="relative flex-1 cursor-pointer">
                  <input
                    type="radio"
                    name="scenario"
                    value={s}
                    checked={scenario === s}
                    onChange={() => start(s, false)}
                    className="peer sr-only"
                  />
                  <span className="flex min-h-10 items-center justify-center rounded-full px-3 whitespace-nowrap text-muted-foreground hover:text-foreground peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#eca8d6]">
                    {s === "issues" ? "Flagged invoice" : "Clean invoice"}
                  </span>
                </label>
              ))}
            </fieldset>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-y border-white/15">
            <div
              role="group"
              aria-label="Walkthrough steps"
              className="flex min-h-12 w-full items-stretch justify-between gap-1 sm:gap-4 sm:w-auto lg:gap-8 xl:gap-12"
            >
              {steps.map((name, i) => {
                const [full, short] = name === "review" && clean ? ["Audit result", "Result"] : labels[name];
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => dispatch({ type: "step", step: name })}
                    aria-current={step === name ? "step" : undefined}
                    aria-controls="audit-frame"
                    className={cn(
                      "relative flex flex-1 items-center justify-center gap-2 border-b-2 text-sm font-medium whitespace-nowrap sm:flex-auto sm:gap-2.5 md:text-[15px]",
                      step === name
                        ? "border-[#eca8d6] text-[#eca8d6]"
                        : "border-transparent text-muted-foreground hover:text-primary",
                    )}
                  >
                    <span className="hidden font-mono text-xs md:inline">0{i + 1}</span>
                    <span className="hidden sm:inline">{full}</span>
                    <span className="sm:hidden">{short}</span>
                  </button>
                );
              })}
            </div>
            <div
              data-playback
              className="ml-auto flex items-center gap-1 text-sm font-medium text-primary max-sm:absolute max-sm:top-4 max-sm:right-3 sm:gap-3 lg:gap-6"
            >
              {step !== "review" && !reduced && (
                <button
                  className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 hover:text-[#eca8d6]"
                  aria-label={playing ? "Pause" : "Play"}
                  onClick={() => dispatch({ type: playing ? "pause" : "resume" })}
                >
                  {playing ? (
                    <>
                      <Pause className="size-4" aria-hidden />
                      <span className="max-[370px]:sr-only">Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="size-4" aria-hidden />
                      <span className="max-[370px]:sr-only">Play</span>
                    </>
                  )}
                </button>
              )}
              <button
                className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 hover:text-[#eca8d6]"
                onClick={() => start(scenario, true)}
              >
                <RotateCcw className="size-4" aria-hidden />
                <span className="max-lg:sr-only">Replay</span>
              </button>
            </div>
          </div>
          {/* The playback clock and the visible progress bar are one CSS animation. */}
          {step !== "review" && !reduced && (
            <div aria-hidden className="relative h-px">
              <div
                key={run + step + retrieving}
                className="audit-clock absolute inset-x-0 -top-px h-0.5 origin-left bg-[#eca8d6]"
                style={{ animationDuration: duration + "ms", animationPlayState: playing ? "running" : "paused" }}
                onAnimationEnd={() => dispatch({ type: "tick" })}
              />
            </div>
          )}
          <p role="status" className="sr-only">
            Step {steps.indexOf(step) + 1} of 4. {clean && step === "review" ? "Audit result" : labels[step][0]}
          </p>
          <div
            id="audit-frame"
            key={run + scenario + step}
            className="audit-frame pt-5 sm:pt-7"
            data-playing={playing}
            onFocusCapture={() => {
              if (playing) dispatch({ type: "pause" });
            }}
          >
            {step === "invoice" && (
              <Portal
                scenario={scenario}
                animate={playing && !reduced}
                opening={retrieving && !reduced}
                openInvoice={() => dispatch({ type: "step", step: "invoice" })}
                next={() => move({ type: "select", chargeId: rent.line.id })}
              />
            )}
            {step === "evidence" && (
              <Comparison
                scenario={scenario}
                finding={finding}
                animate={playing && !reduced}
                review={() => move({ type: "step", step: "review" })}
                history={() => move({ type: "step", step: "history" })}
              />
            )}
            {step === "history" && (
              <ChargeHistory
                scenario={scenario}
                invoice={getInvoice(scenario, period)}
                selected={selected}
                select={(id) => move({ type: "select", chargeId: id })}
                month={(p) => dispatch({ type: "month", period: p })}
                review={() => move({ type: "step", step: "review" })}
              />
            )}
            {step === "review" &&
              (finding ? (
                <DraftReview
                  finding={finding}
                  line={selected}
                  body={state.edits[finding.id]}
                  edit={(value) => dispatch({ type: "edit", findingId: finding.id, value })}
                  evidence={() => move({ type: "step", step: "evidence" })}
                />
              ) : (
                <Matched />
              ))}
          </div>
        </div>
      </section>
      <FeaturesSection
        inspect={(chargeId) => {
          if (clean) start("issues", false);
          move({ type: "select", chargeId });
        }}
      />
    </>
  );
}
