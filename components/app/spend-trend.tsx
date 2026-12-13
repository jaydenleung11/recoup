"use client";

import { motion } from "framer-motion";
import { useState } from "react";
import { CartesianGrid, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { usePrefersReducedMotion } from "@/components/landing/use-reduced-motion";
import { fmt, fmtSigned, formatPeriod, formatPeriodShort, money } from "@/lib/ui";
import { cn } from "@/lib/utils";

export type TrendPoint = {
  period: string;
  actual: { cents: number };
  expected: { cents: number };
};

type Props = {
  points: TrendPoint[];
  selectedPeriod?: string;
  onSelectPeriod?: (period: string) => void;
};

const AXIS_WIDTH = 58;
const PINK = "#eca8d6";
const MUTED = "#aaa6ad";
const usd = (cents: number) => fmt(money(cents));

function values(point: TrendPoint) {
  const difference = money(point.actual.cents - point.expected.cents);
  return {
    month: formatPeriod(point.period),
    expected: usd(point.expected.cents),
    billed: usd(point.actual.cents),
    difference: fmtSigned(difference),
    status: difference.cents === 0 ? "Difference" : difference.cents > 0 ? "Flagged for review" : "Below expected",
  };
}

// Keep axis labels rounded and avoid magnifying a few dollars on a matched invoice.
function dollarTicks(points: TrendPoint[]) {
  const amounts = points.flatMap((point) => [point.actual.cents, point.expected.cents]);
  const low = Math.min(...amounts);
  const high = Math.max(...amounts);
  const step =
    [5000, 10000, 20000, 50000, 100000, 200000, 500000].find((n) => high - low <= n * 3) ??
    Math.ceil((high - low) / 300000) * 100000;
  const padding = Math.max(3000, step * 0.2);
  const start = Math.floor((low - padding) / step) * step;
  const end = Math.ceil((high + padding) / step) * step;
  return Array.from({ length: (end - start) / step + 1 }, (_, i) => start + i * step);
}

export function SpendTrend({ points, selectedPeriod, onSelectPeriod }: Props) {
  const reduced = usePrefersReducedMotion();
  const [period, setPeriod] = useState<string>();
  const [tooltip, setTooltip] = useState<string>();
  const selected = points.find((p) => p.period === (selectedPeriod ?? period)) ?? points.at(-1);
  if (!selected) return <p className="text-sm text-muted-foreground">No months to chart yet.</p>;

  const current = values(selected);
  const ticks = dollarTicks(points);
  const over = selected.actual.cents > selected.expected.cents;
  const labelIndex = points.indexOf(selected);
  const billedColor = points.some((point) => point.actual.cents > point.expected.cents) ? PINK : "var(--foreground)";
  return (
    <div className="@container min-w-0 tabular-nums">
      <div aria-live="polite" aria-atomic="true">
        <p className="mb-5 font-display text-2xl tracking-tight @sm:text-3xl">{current.month}</p>
        <motion.dl
          key={selected.period}
          initial={reduced ? false : { opacity: 0.55, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.24, ease: "easeOut" }}
          className="grid grid-cols-[1fr_1fr_auto] gap-1.5 text-xl font-medium tracking-tight @sm:text-3xl"
        >
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-normal tracking-normal text-foreground/70 @sm:text-sm">
              <span className="w-4 border-t-2 border-dashed border-foreground/65" />
              Expected
            </dt>
            <dd className="mt-1">{current.expected}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-normal tracking-normal text-foreground/70 @sm:text-sm">
              <span className="w-4 border-t-2" style={{ borderColor: billedColor }} />
              Billed
            </dt>
            <dd className="mt-1">{current.billed}</dd>
          </div>
          <div className={cn("text-right", over && "text-[#eca8d6]")}>
            <dt className="text-xs font-normal tracking-normal @sm:text-sm">{current.status}</dt>
            <dd className="mt-1">{current.difference}</dd>
          </div>
        </motion.dl>
      </div>

      {/* Each HTML button spans one entire chart band, including its label. Mouse, touch and
          keyboard users select the same data point without trying to hit a small SVG dot. */}
      <div className="mt-5 overflow-x-auto">
        <div className="relative" style={{ minWidth: AXIS_WIDTH + points.length * 44 }}>
          <div className="pointer-events-none h-36 @sm:h-52" aria-hidden="true">
            <ResponsiveContainer initialDimension={{ width: 360, height: 144 }}>
              <LineChart accessibilityLayer={false} data={points} margin={{ left: 0, right: 0, top: 16, bottom: 16 }}>
                <CartesianGrid vertical={false} stroke="var(--foreground)" strokeOpacity={0.14} strokeDasharray="3 4" />
                <XAxis hide dataKey="period" scale="band" />
                <YAxis
                  width={AXIS_WIDTH}
                  ticks={ticks}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  tick={{ fontSize: 12, fill: MUTED }}
                  tickFormatter={usd}
                  domain={[ticks[0], ticks[ticks.length - 1]]}
                />
                {over && (
                  <ReferenceLine
                    segment={[
                      { x: selected.period, y: selected.expected.cents },
                      { x: selected.period, y: selected.actual.cents },
                    ]}
                    stroke={PINK}
                    strokeOpacity={0.8}
                    strokeDasharray="2 4"
                    strokeWidth={1.5}
                  />
                )}
                <Line
                  dataKey="expected.cents"
                  stroke={MUTED}
                  strokeDasharray="5 5"
                  strokeWidth={2}
                  dot={{ r: 5, fill: "var(--card)", strokeWidth: 1.5, strokeDasharray: "none" }}
                  isAnimationActive={!reduced}
                  animationDuration={520}
                  animationEasing="ease-out"
                >
                  {over && (
                    <LabelList
                      position="bottom"
                      offset={8}
                      fill={MUTED}
                      fontSize={12}
                      valueAccessor={(_, i) => (i === labelIndex ? current.expected : "")}
                    />
                  )}
                </Line>
                <Line
                  dataKey="actual.cents"
                  stroke={billedColor}
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: billedColor, stroke: "var(--card)", strokeWidth: 1.5 }}
                  isAnimationActive={!reduced}
                  animationDuration={800}
                  animationEasing="ease-out"
                >
                  <LabelList
                    position="top"
                    offset={8}
                    fill={billedColor}
                    fontWeight={500}
                    fontSize={12}
                    valueAccessor={(_, i) => (i === labelIndex ? current.billed : "")}
                  />
                </Line>
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div
            role="group"
            aria-label="Select a month to inspect its charges"
            className="absolute inset-0 flex"
            style={{ left: AXIS_WIDTH }}
          >
            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{ x: `${labelIndex * 100}%` }}
              transition={{ duration: reduced ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none absolute inset-y-0 left-0 border-b-2 border-current bg-current/5"
              style={{ width: `${100 / points.length}%`, color: billedColor }}
            />
            {points.map((point, i) => {
              const { month, expected, billed, difference, status } = values(point);
              const active = point.period === selected.period;
              return (
                <button
                  type="button"
                  key={point.period}
                  className={cn(
                    "group flex min-w-0 flex-1 cursor-pointer flex-col justify-end hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-[#eca8d6] motion-safe:transition-colors",
                    active ? "font-medium" : "text-foreground/70",
                  )}
                  style={{ outlineOffset: -2, color: active ? billedColor : undefined }}
                  aria-label={`${month}, ${expected} expected, ${billed} billed, ${difference} ${status.toLowerCase()}`}
                  aria-pressed={active}
                  onMouseEnter={() => setTooltip(point.period)}
                  onMouseLeave={() => setTooltip(undefined)}
                  onFocus={() => setTooltip(point.period)}
                  onBlur={() => setTooltip(undefined)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setTooltip(undefined);
                    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                      const next =
                        event.key === "ArrowLeft"
                          ? event.currentTarget.previousElementSibling
                          : event.currentTarget.nextElementSibling;
                      if (next instanceof HTMLButtonElement) {
                        event.preventDefault();
                        next.focus();
                      }
                    }
                  }}
                  onClick={() => {
                    setTooltip(undefined);
                    setPeriod(point.period);
                    onSelectPeriod?.(point.period);
                  }}
                >
                  <span className="flex h-11 w-full items-center justify-center font-mono text-xs motion-safe:transition-transform motion-safe:group-active:scale-95">
                    {formatPeriodShort(point.period)}
                  </span>
                  {tooltip === point.period && (
                    <motion.span
                      initial={reduced ? false : { opacity: 0, y: 3 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: reduced ? 0 : 0.14 }}
                      role="tooltip"
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1 z-10 w-40 rounded-md border border-foreground/20 bg-[#141416] p-3 text-left text-xs font-normal text-foreground shadow-lg"
                      style={
                        i < points.length / 2
                          ? { left: `${(i / points.length) * 100}%` }
                          : { right: `${((points.length - 1 - i) / points.length) * 100}%` }
                      }
                    >
                      <span className="mb-2 block font-medium">{month}</span>
                      <span className="flex justify-between">
                        <span>Expected</span>
                        {expected}
                      </span>
                      <span className="mt-1 flex justify-between" style={{ color: billedColor }}>
                        <span>Billed</span>
                        {billed}
                      </span>
                    </motion.span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="h-11" />
        </div>
      </div>

      <details className="mt-2 text-sm">
        <summary className="w-fit cursor-pointer py-3 text-foreground/65 hover:text-foreground">View as table</summary>
        <table className="w-full text-right text-xs @sm:text-sm">
          <caption className="sr-only">Monthly charges</caption>
          <thead>
            <tr className="border-b [&>th]:py-2 [&>th]:font-medium">
              <th scope="col" className="text-left">
                Month
              </th>
              <th scope="col">Expected</th>
              <th scope="col">Billed</th>
              <th scope="col">Difference</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => {
              const row = values(point);
              return (
                <tr key={point.period} className="border-b">
                  <th scope="row" className="py-2 text-left font-normal">
                    <span className="hidden @sm:inline">{row.month}</span>
                    <span className="@sm:hidden">
                      {formatPeriodShort(point.period)} ’{point.period.slice(2, 4)}
                    </span>
                  </th>
                  <td>{row.expected}</td>
                  <td>{row.billed}</td>
                  <td>{row.difference}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
    </div>
  );
}
