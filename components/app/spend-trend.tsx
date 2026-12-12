"use client";
// Billed vs. expected by month. Emphasis form: months billed above what the lease implies are the accent hue,
// the rest are neutral gray; "expected" is a tick across each column. Every value is also in the table view.
import { useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Money, Period } from "@/lib/contracts";
import { fmt, fmtSigned, formatPeriod, formatPeriodShort, money } from "@/lib/ui";
import { cn } from "@/lib/utils";

export type TrendPoint = { period: Period; actual: Money; expected: Money };

const ACCENT = "#257de0";
const NEUTRAL = "#6f6f78";

function niceScale(maxCents: number) {
  const dollars = Math.max(maxCents / 100, 1);
  const steps = [100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000, 100000];
  const step = steps.find((s) => Math.ceil(dollars / s) <= 4) ?? 100000;
  const top = Math.ceil(dollars / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  return { top, ticks };
}

function tickLabel(dollars: number, top: number) {
  if (top >= 10000) return dollars === 0 ? "$0" : `$${dollars / 1000}K`;
  return `$${dollars.toLocaleString("en-US")}`;
}

export function SpendTrend({ points }: { points: TrendPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  if (points.length === 0) return <p className="text-sm text-muted-foreground">No months to chart yet.</p>;

  const { top, ticks } = niceScale(Math.max(...points.flatMap((p) => [p.actual.cents, p.expected.cents])));
  const pct = (cents: number) => `${Math.min(100, (cents / 100 / top) * 100)}%`;
  const last = points.length - 1;

  return (
    <div>
      <ul className="mb-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground" aria-label="Legend">
        <li className="flex items-center gap-2">
          <span className="size-3 rounded-[3px]" style={{ backgroundColor: ACCENT }} aria-hidden="true" />
          Billed above expected
        </li>
        <li className="flex items-center gap-2">
          <span className="size-3 rounded-[3px]" style={{ backgroundColor: NEUTRAL }} aria-hidden="true" />
          Billed as expected
        </li>
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-4 bg-foreground" aria-hidden="true" />
          Expected from your lease
        </li>
      </ul>

      <div className="relative ml-12 mt-6 h-52" role="group" aria-label="Billed versus expected by month">
        {ticks.map((t) => (
          <div
            key={t}
            className="absolute inset-x-0 border-t border-foreground/10"
            style={{ bottom: `${(t / top) * 100}%` }}
          >
            <span className="absolute -left-12 w-10 -translate-y-1/2 pr-1 text-right text-xs tabular-nums text-muted-foreground">
              {tickLabel(t, top)}
            </span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {points.map((p, i) => {
            const over = p.actual.cents > p.expected.cents;
            const diff = money(p.actual.cents - p.expected.cents);
            const align = i <= 1 ? "left-0" : i >= last - 1 ? "right-0" : "left-1/2 -translate-x-1/2";
            return (
              <button
                key={p.period}
                type="button"
                className="group relative flex-1 outline-none focus-visible:bg-foreground/[0.04] hover:bg-foreground/[0.03]"
                aria-label={`${formatPeriod(p.period)}: billed ${fmt(p.actual)}, expected ${fmt(p.expected)}${
                  diff.cents === 0 ? "" : `, ${fmtSigned(diff)} ${over ? "above" : "below"} expected`
                }`}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive((a) => (a === i ? null : a))}
                onFocus={() => setActive(i)}
                onBlur={() => setActive((a) => (a === i ? null : a))}
              >
                <span
                  className="absolute bottom-0 left-1/2 w-6 max-w-[60%] -translate-x-1/2 rounded-t-[4px]"
                  style={{ height: pct(p.actual.cents), backgroundColor: over ? ACCENT : NEUTRAL }}
                />
                <span
                  className="absolute left-1/2 h-0.5 w-9 max-w-[85%] -translate-x-1/2 bg-foreground"
                  style={{ bottom: pct(p.expected.cents) }}
                />
                {over && i === last ? (
                  <span
                    className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap pb-1 text-xs font-medium tabular-nums"
                    style={{ bottom: pct(p.actual.cents) }}
                  >
                    {fmt(p.actual)}
                  </span>
                ) : null}
                {active === i ? (
                  <span
                    role="tooltip"
                    className={cn(
                      "pointer-events-none absolute bottom-full z-10 mb-3 w-44 border border-foreground/15 bg-background p-3 text-left text-xs shadow-md",
                      align,
                    )}
                  >
                    <span className="block text-muted-foreground">{formatPeriod(p.period)}</span>
                    <span className="mt-1 block text-sm font-semibold">{fmt(p.actual)} billed</span>
                    <span className="mt-0.5 block text-muted-foreground">{fmt(p.expected)} expected</span>
                    {diff.cents !== 0 ? (
                      <span className="mt-0.5 block text-muted-foreground">
                        {fmtSigned(diff)} {over ? "above" : "below"} expected
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
      <div className="ml-12 mt-2 flex" aria-hidden="true">
        {points.map((p) => (
          <span key={p.period} className="flex-1 text-center text-xs text-muted-foreground">
            {formatPeriodShort(p.period)}
          </span>
        ))}
      </div>

      <details className="mt-5 text-sm">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">View as table</summary>
        <Table className="mt-3">
          <TableHeader>
            <TableRow>
              <TableHead>Month</TableHead>
              <TableHead className="text-right">Billed</TableHead>
              <TableHead className="text-right">Expected</TableHead>
              <TableHead className="text-right">Difference</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {points.map((p) => (
              <TableRow key={p.period}>
                <TableCell>{formatPeriod(p.period)}</TableCell>
                <TableCell className="text-right tabular-nums">{fmt(p.actual)}</TableCell>
                <TableCell className="text-right tabular-nums">{fmt(p.expected)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtSigned(money(p.actual.cents - p.expected.cents))}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
    </div>
  );
}
