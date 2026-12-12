// lib/detect/renewal.ts. Pure lease renewal comparison. Annual impact = (proposed monthly total - current) x 12.
import type { LeaseFee, LeaseTerms, RenewalComparison, RenewalRow } from "../contracts";
import type { CompareRenewal } from "../seams";
import { fmtMoney, normalize, sum, usd } from "./format";

// Recurring = dated (start and end) or described as monthly; one-time concessions are not monthly costs.
const recurringConcessions = (lease: LeaseTerms): number =>
  sum(
    lease.concessions
      .filter((c) => (c.startDate && c.endDate) || /\b(monthly|per month|each month|every month)\b/i.test(c.description))
      .map((c) => c.amount.cents),
  );

const monthlyTotal = (lease: LeaseTerms): number =>
  lease.monthlyRent.cents + sum(lease.fees.map((f) => f.amount.cents)) - recurringConcessions(lease);

function feeTotals(fees: readonly LeaseFee[]): Map<string, { term: string; cents: number; fee: LeaseFee }> {
  const out = new Map<string, { term: string; cents: number; fee: LeaseFee }>();
  for (const fee of fees) {
    const key = normalize(fee.description);
    const prev = out.get(key);
    out.set(key, {
      term: prev?.term ?? fee.description,
      cents: (prev?.cents ?? 0) + fee.amount.cents,
      fee: prev?.fee ?? fee,
    });
  }
  return out;
}

const verb = (from: number, to: number): string => (to > from ? "rises" : "falls");

export const compareRenewal: CompareRenewal = (current: LeaseTerms, proposed: LeaseTerms): RenewalComparison => {
  const cur = feeTotals(current.fees);
  const prop = feeTotals(proposed.fees);

  const rows: RenewalRow[] = [
    {
      term: "Base rent",
      current: current.monthlyRent,
      proposed: proposed.monthlyRent,
      delta: usd(proposed.monthlyRent.cents - current.monthlyRent.cents),
    },
  ];
  const changedClauses: RenewalComparison["changedClauses"] = [];

  if (proposed.monthlyRent.cents !== current.monthlyRent.cents) {
    changedClauses.push({
      ...(proposed.rentSource?.section ? { section: proposed.rentSource.section } : {}),
      summary: `Base rent ${verb(current.monthlyRent.cents, proposed.monthlyRent.cents)} from ${fmtMoney(current.monthlyRent.cents)} to ${fmtMoney(proposed.monthlyRent.cents)}.`,
    });
  }

  // Current fees first (their order), then fees that only exist in the proposal.
  const keys = [...cur.keys(), ...[...prop.keys()].filter((k) => !cur.has(k))];
  for (const key of keys) {
    const c = cur.get(key);
    const p = prop.get(key);
    const term = (p ?? c)!.term;
    const from = c?.cents ?? 0;
    const to = p?.cents ?? 0;
    rows.push({ term, current: usd(from), proposed: usd(to), delta: usd(to - from) });
    if (from === to) continue;
    const section = (p?.fee.source ?? c?.fee.source)?.section;
    const summary =
      from === 0
        ? `${term} added at ${fmtMoney(to)} per month.`
        : to === 0
          ? `${term} removed (was ${fmtMoney(from)} per month).`
          : `${term} ${verb(from, to)} from ${fmtMoney(from)} to ${fmtMoney(to)}.`;
    changedClauses.push({ ...(section ? { section } : {}), summary });
  }

  const cc = recurringConcessions(current);
  const pc = recurringConcessions(proposed);
  if (cc !== pc) {
    changedClauses.push({
      summary:
        pc === 0
          ? `Monthly concession removed (was ${fmtMoney(cc)} per month).`
          : cc === 0
            ? `Monthly concession added at ${fmtMoney(pc)} per month.`
            : `Monthly concession ${verb(cc, pc)} from ${fmtMoney(cc)} to ${fmtMoney(pc)}.`,
    });
  }

  const cl = current.lateFee;
  const pl = proposed.lateFee;
  if (cl && pl) {
    if (cl.amount.cents !== pl.amount.cents || cl.graceDays !== pl.graceDays) {
      changedClauses.push({
        ...(pl.source?.section ? { section: pl.source.section } : {}),
        summary: `Late fee changes from ${fmtMoney(cl.amount.cents)} after ${cl.graceDays} grace days to ${fmtMoney(pl.amount.cents)} after ${pl.graceDays} grace days.`,
      });
    }
  } else if (cl || pl) {
    changedClauses.push({
      ...((pl ?? cl)?.source?.section ? { section: (pl ?? cl)!.source!.section! } : {}),
      summary: pl
        ? "A late fee clause is added in the proposed lease."
        : "The late fee clause is removed in the proposed lease.",
    });
  }

  const currentMonthlyTotal = monthlyTotal(current);
  const proposedMonthlyTotal = monthlyTotal(proposed);
  return {
    rows,
    currentMonthlyTotal: usd(currentMonthlyTotal),
    proposedMonthlyTotal: usd(proposedMonthlyTotal),
    annualImpact: usd((proposedMonthlyTotal - currentMonthlyTotal) * 12),
    changedClauses,
  };
};
