import type { Money, RenewalComparison, RenewalRow } from "@/lib/contracts";

// Slider values and calculations stay in integer cents, including non-round offers.
export function counterofferRange({ current, proposed }: RenewalRow) {
  const maximum = proposed.cents;
  const lower = Math.min(current.cents, maximum);
  const step = [500, 100, 1].find((n) => maximum % n === 0 && lower % n === 0) ?? 1;
  const minimum = Math.floor((lower * 4) / (5 * step)) * step;
  const initial = maximum - Math.floor((maximum - lower) / (2 * step)) * step;
  return { minimum, maximum, step, initial };
}

export function estimateRenewal(report: RenewalComparison, offeredBase: Money, targetCents: number) {
  const monthlyReduction = offeredBase.cents - targetCents;
  const savings = monthlyReduction * 12;
  return {
    rent: { ...offeredBase, cents: targetCents },
    monthlyTotal: { ...report.proposedMonthlyTotal, cents: report.proposedMonthlyTotal.cents - monthlyReduction },
    change: { ...report.annualImpact, cents: report.annualImpact.cents - savings },
    savings: { ...offeredBase, cents: savings },
  };
}
