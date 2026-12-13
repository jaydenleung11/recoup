import { ArrowUpRight } from "lucide-react";
import { findingFor, getInvoice, usd } from "./audit-demo-data";

export function FeaturesSection({ inspect }: { inspect: (line: string) => void }) {
  return (
    <section id="features" className="relative border-b border-white/15 py-16 lg:py-28">
      <div className="mx-auto grid max-w-[1400px] gap-10 px-5 sm:px-8 lg:grid-cols-12 lg:px-12">
        <div className="lg:col-span-5">
          <span className="mb-5 inline-flex items-center gap-3 font-mono text-sm text-muted-foreground">
            <span className="h-px w-12 bg-foreground/30" /> What we check
          </span>
          <h2 className="font-display text-5xl leading-[.95] tracking-tight md:text-7xl lg:text-[clamp(4rem,6vw,6rem)]">
            Charges,
            <br />
            <span className="text-muted-foreground">with context.</span>
          </h2>
          <p className="mt-6 max-w-sm text-lg text-muted-foreground">
            Pick a December charge to see why it was flagged and what to ask.
          </p>
        </div>
        <div className="self-center border-t border-white/20 lg:col-span-7">
          {getInvoice("issues").lines.map((item) => {
            const flag = findingFor("issues", item);
            if (!flag) return null;
            return (
              <a
                key={item.id}
                href="#demo"
                onClick={() => inspect(item.id)}
                className="group flex items-center gap-3 border-b border-white/20 py-5 transition-colors hover:bg-[#eca8d6]/5 focus-visible:bg-white/5 sm:gap-6"
              >
                <span className="text-lg leading-tight transition-transform group-hover:translate-x-2 sm:text-2xl">
                  {flag.title}
                </span>
                <span className="ml-auto font-mono text-sm text-[#eca8d6] sm:text-base">+{usd(flag.recoverable)}</span>
                <ArrowUpRight
                  aria-hidden
                  className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white"
                />
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
}
