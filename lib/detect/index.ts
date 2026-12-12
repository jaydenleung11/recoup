// lib/detect. Lane 3 owns. PURE, deterministic audit: six detectors + E = R + F + U - C, D = A - E.
// No I/O, no clock, no randomness, no LLM. Same snapshot in -> same AuditResult out.
// Money is integer cents. Findings are POTENTIAL discrepancies; wording asks for clarification, never accuses.
import type {
  AuditResult,
  Confidence,
  EvidenceItem,
  Finding,
  FindingKind,
  HousingSnapshot,
  InquiryThread,
  Invoice,
  InvoiceLine,
  LeaseFee,
  LeaseTerms,
  Money,
  MonthlyReconciliation,
} from "../contracts";
import type { RunAudit } from "../seams";
import {
  addDays,
  dateOnly,
  firstDayOfPeriod,
  fmtMoney,
  lastDayOfPeriod,
  monthName,
  normalize,
  ordinal,
  ordinalWord,
  sum,
  timesPhrase,
  tokens,
  usd,
} from "./format";

export { compareRenewal } from "./renewal";

export interface DetectConfig {
  /** A utility line is anomalous above this multiple of its trailing mean... */
  utilityMultiplier: number;
  /** ...and above the mean by more than this many cents. */
  utilityFloorCents: number;
  /** Prior invoices that form the baseline. Fewer than this -> never flag, use the actual. */
  utilityLookback: number;
  /** Descriptions containing these words must match a lease fee EXACTLY (no fuzzy matching). */
  vagueWords: readonly string[];
}

export const DEFAULT_CONFIG: DetectConfig = {
  utilityMultiplier: 1.5,
  utilityFloorCents: 5000,
  utilityLookback: 3,
  vagueWords: [
    "admin",
    "administrative",
    "administration",
    "processing",
    "service",
    "services",
    "convenience",
    "miscellaneous",
    "misc",
    "other",
    "additional",
    "general",
    "handling",
    "management",
  ],
};

export interface AuditOptions {
  /** Renter-confirmed recoveries (sum of resolved inquiry threads). The snapshot cannot know this. */
  confirmedSavings?: Money;
  config?: Partial<DetectConfig>;
}

/** Sum of `recovered` across resolved threads. Pass the result to runAudit as `confirmedSavings`. */
export function confirmedSavingsFrom(threads: readonly InquiryThread[]): Money {
  return usd(sum(threads.filter((t) => t.status === "resolved").map((t) => t.recovered?.cents ?? 0)));
}

const KIND_ORDER: readonly FindingKind[] = [
  "rent_mismatch",
  "duplicate_charge",
  "late_fee_on_time",
  "unexplained_fee",
  "missing_concession",
  "utility_anomaly",
];

const RULE: Record<FindingKind, string> = {
  rent_mismatch: "rent_mismatch.v1",
  duplicate_charge: "duplicate_charge.v1",
  late_fee_on_time: "late_fee_on_time.v1",
  unexplained_fee: "unexplained_fee.v1",
  missing_concession: "missing_concession.v1",
  utility_anomaly: "utility_anomaly.v1",
};

const CHECK_LABEL: Record<FindingKind, string> = {
  rent_mismatch: "Rent matches the lease",
  duplicate_charge: "No duplicate charges",
  late_fee_on_time: "No late fees on on-time payments",
  unexplained_fee: "Every fee is documented in the lease",
  missing_concession: "Lease concessions are applied",
  utility_anomaly: "Utilities within normal range",
};

type Draft = Omit<Finding, "id" | "status">;

const draft = (
  kind: FindingKind,
  period: string,
  recoverable: number,
  confidence: Confidence,
  title: string,
  evidence: EvidenceItem[],
): Draft => ({ kind, period, recoverable: usd(recoverable), confidence, rule: RULE[kind], title, evidence });

/** Evidence item with optional keys only when present (keeps output free of `undefined` keys). */
const ev = (item: EvidenceItem): EvidenceItem =>
  Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined)) as unknown as EvidenceItem;

// ---------------------------------------------------------------------------------------------
// rent_mismatch (high): invoice rent lines vs lease monthly rent. Only overcharges are findings.
// ---------------------------------------------------------------------------------------------
function detectRentMismatch(inv: Invoice, lease: LeaseTerms, claimed: Set<string>): Draft[] {
  // Only periods inside the lease term are compared; later invoices may be billed at a renewed rent.
  if (inv.period < lease.startDate.slice(0, 7) || inv.period > lease.endDate.slice(0, 7)) return [];
  const rentLines = inv.lines.filter((l) => l.category === "rent");
  if (rentLines.length === 0) return [];
  const actual = sum(rentLines.map((l) => l.amount.cents));
  const expected = lease.monthlyRent.cents;
  const diff = actual - expected;
  if (diff <= 0) return [];
  for (const l of rentLines) claimed.add(l.id);
  const section = lease.rentSource?.section;
  return [
    draft(
      "rent_mismatch",
      inv.period,
      diff,
      "high",
      `${monthName(inv.period)} rent is ${fmtMoney(diff)} above the lease amount`,
      [
        ev({
          label: "Lease rent",
          leaseRef: lease.rentSource,
          expected: usd(expected),
          note: `${section ? `Lease ${section}` : "The lease"} sets base rent at ${fmtMoney(expected)} through ${monthName(lease.endDate.slice(0, 7))} ${lease.endDate.slice(0, 4)}.`,
        }),
        ev({
          label: "Invoice rent line",
          invoiceId: inv.id,
          lineId: rentLines[0]!.id,
          expected: usd(expected),
          actual: usd(actual),
          note: `${monthName(inv.period)} invoice charges ${fmtMoney(actual)} base rent, ${fmtMoney(diff)} more than the lease.`,
        }),
      ],
    ),
  ];
}

// ---------------------------------------------------------------------------------------------
// duplicate_charge (high): same description + amount more often than the lease allows.
// ---------------------------------------------------------------------------------------------
function detectDuplicates(inv: Invoice, lease: LeaseTerms, claimed: Set<string>): Draft[] {
  const groups = new Map<string, InvoiceLine[]>();
  for (const l of inv.lines) {
    // Rent is compared by sum (a split rent is legitimate); credits are not charges.
    // Utility and tax lines legitimately repeat the same amount; they are never duplicate candidates.
    if (
      l.amount.cents <= 0 ||
      l.category === "concession" ||
      l.category === "rent" ||
      l.category === "utility" ||
      l.category === "tax" ||
      claimed.has(l.id)
    )
      continue;
    const words = tokens(l.description);
    const key = `${words.length ? words.join(" ") : normalize(l.description)}|${l.amount.cents}`;
    const g = groups.get(key);
    if (g) g.push(l);
    else groups.set(key, [l]);
  }
  const out: Draft[] = [];
  for (const lines of groups.values()) {
    const first = lines[0]!;
    const firstKey = tokens(first.description).join(" ") || normalize(first.description);
    const leaseMatches = lease.fees.filter(
      (f) =>
        (tokens(f.description).join(" ") || normalize(f.description)) === firstKey &&
        f.amount.cents === first.amount.cents,
    );
    const allowed = Math.max(1, leaseMatches.length);
    const extra = lines.length - allowed;
    if (extra <= 0) continue;
    for (const l of lines.slice(allowed)) claimed.add(l.id);

    const desc = first.description;
    const short = desc.toLowerCase().replace(/ fee$/, "");
    const amount = first.amount.cents;
    const evidence: EvidenceItem[] = [];
    const leaseFee = leaseMatches[0];
    if (leaseFee) {
      const section = leaseFee.source?.section;
      evidence.push(
        ev({
          label: `Lease ${desc.toLowerCase()}`,
          leaseRef: leaseFee.source,
          expected: leaseFee.amount,
          note: section
            ? `Lease ${section} sets one ${fmtMoney(amount)} monthly ${desc.toLowerCase()}.`
            : `The lease lists one ${fmtMoney(amount)} monthly ${desc.toLowerCase()}.`,
        }),
      );
    }
    lines.forEach((l, i) => {
      evidence.push(
        ev({
          label: `${ordinalWord(i)} ${short} line`,
          invoiceId: inv.id,
          lineId: l.id,
          actual: l.amount,
          note:
            i === 0
              ? `${desc} ${fmtMoney(amount)}.`
              : `A ${ordinalWord(i).toLowerCase()} ${desc} of ${fmtMoney(amount)} on the same invoice.`,
        }),
      );
    });
    out.push(
      draft(
        "duplicate_charge",
        inv.period,
        extra * amount,
        "high",
        `${desc} appears ${timesPhrase(lines.length)} on the ${monthName(inv.period)} invoice`,
        evidence,
      ),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// late_fee_on_time (high): a late-fee line exists although the payment landed within the grace period.
// A payment record is required; without one the check is inconclusive and nothing is flagged.
// ---------------------------------------------------------------------------------------------
const isLateFeeLine = (l: InvoiceLine): boolean =>
  l.amount.cents > 0 && (l.category === "fee" || l.category === "other") && /\blate\b/i.test(l.description);

interface LateResult {
  drafts: Draft[];
  /** Late-fee lines the lease covers (verified legitimate, or inconclusive); excluded from unexplained_fee. */
  explained: Set<string>;
  /** Late-fee dollars that ARE legitimate (payment was actually late); they belong in expected fees. */
  legitCents: number;
}

function analyzeLateFees(inv: Invoice, snapshot: HousingSnapshot, claimed: Set<string>): LateResult {
  const lease = snapshot.lease;
  // Lines already claimed by another finding (e.g. duplicate_charge) are never claimed twice.
  const lateLines = inv.lines.filter((l) => isLateFeeLine(l) && !claimed.has(l.id));
  const result: LateResult = { drafts: [], explained: new Set(), legitCents: 0 };
  if (!lease.lateFee || lateLines.length === 0) return result;
  for (const l of lateLines) result.explained.add(l.id);

  const clause = lease.lateFee;
  const total = sum(lateLines.map((l) => l.amount.cents));
  const flagExcess = (legit: number) => {
    const excess = total - legit;
    if (excess <= 0) return;
    result.drafts.push(
      draft("unexplained_fee", inv.period, excess, "medium", `Late fee is ${fmtMoney(excess)} above the lease amount`, [
        ev({
          label: "Lease late-fee terms",
          leaseRef: clause.source,
          expected: clause.amount,
          note: `The lease sets the late fee at ${fmtMoney(clause.amount.cents)}.`,
        }),
        ...lateLines.map((l) =>
          ev({
            label: "Late fee line",
            invoiceId: inv.id,
            lineId: l.id,
            expected: clause.amount,
            actual: l.amount,
            note: `A ${fmtMoney(l.amount.cents)} late fee was posted, ${fmtMoney(excess)} more than the lease allows in total. It may be explained by an amendment; please clarify.`,
          }),
        ),
      ]),
    );
  };

  const payments = snapshot.payments.filter((p) => p.dueDate === inv.dueDate);
  if (payments.length === 0) {
    flagExcess(0); // inconclusive on timing, but the amount can still exceed the clause
    return result;
  }

  const graceEnd = addDays(inv.dueDate, clause.graceDays);
  // Amount that must be paid by the grace deadline: the invoice without its own late-fee lines.
  const needed = inv.total.cents - sum(inv.lines.filter(isLateFeeLine).map((l) => l.amount.cents));
  const paidBy = (limit: string): number =>
    sum(payments.filter((p) => dateOnly(p.paidAt) <= limit).map((p) => p.amount.cents));

  if (paidBy(graceEnd) < needed) {
    // Late, or ambiguous: paid dates are UTC days, so a payment one UTC day after the grace end may
    // still have been on time locally. Ambiguous cases emit no late_fee_on_time finding; the fee is
    // treated as legitimate (capped at the lease amount) so the reconciliation stays consistent.
    result.legitCents = Math.min(total, clause.amount.cents);
    flagExcess(result.legitCents);
    return result;
  }

  for (const l of lateLines) claimed.add(l.id);
  const payer = payments[0]!.method === "autopay" ? "Autopay" : "Payment";
  result.drafts.push(
    draft("late_fee_on_time", inv.period, total, "high", "Late fee charged on an on-time payment", [
      ev({
        label: "Lease late-fee terms",
        leaseRef: clause.source,
        note: `Rent is due on the ${ordinal(clause.dueDay)} with a ${clause.graceDays}-day grace period (late after ${graceEnd}).`,
      }),
      ...payments.map((payment) =>
        ev({
          label: `${monthName(inv.period)} payment`,
          paymentId: payment.id,
          actual: payment.amount,
          note: `${payer} paid ${fmtMoney(payment.amount.cents)} on ${dateOnly(payment.paidAt)}, before the grace period ended.`,
        }),
      ),
      ...lateLines.map((l) =>
        ev({
          label: "Late fee line",
          invoiceId: inv.id,
          lineId: l.id,
          expected: usd(0),
          actual: l.amount,
          note: `A ${fmtMoney(l.amount.cents)} late fee was posted on ${dateOnly(inv.postedAt)}.`,
        }),
      ),
    ]),
  );
  return result;
}

// ---------------------------------------------------------------------------------------------
// unexplained_fee (medium): fee line with no matching lease fee, or above its documented amount.
// ---------------------------------------------------------------------------------------------
function findLeaseFee(
  description: string,
  fees: readonly LeaseFee[],
  used: Set<string>,
  cfg: DetectConfig,
  amountCents: number,
): LeaseFee | undefined {
  const free = fees.filter((f) => !used.has(f.id));
  const n = normalize(description);
  const exact = free.find((f) => normalize(f.description) === n);
  if (exact) return exact;
  const words = tokens(description);
  const vague = words.some((w) => cfg.vagueWords.includes(w));
  if (vague || words.length === 0) return undefined; // vague wording must match exactly
  return free.find((f) => {
    const other = tokens(f.description);
    // Partial wording matches only count with an equal amount ("Parking" must not explain "Parking violation").
    return (
      f.amount.cents === amountCents &&
      other.length > 0 &&
      (words.every((w) => other.includes(w)) || other.every((w) => words.includes(w)))
    );
  });
}

function detectUnexplained(
  inv: Invoice,
  lease: LeaseTerms,
  cfg: DetectConfig,
  claimed: Set<string>,
  explainedLate: Set<string>,
): Draft[] {
  const out: Draft[] = [];
  const used = new Set<string>();
  for (const l of inv.lines) {
    if ((l.category !== "fee" && l.category !== "other") || l.amount.cents <= 0 || claimed.has(l.id) || explainedLate.has(l.id)) continue;
    const fee = findLeaseFee(l.description, lease.fees, used, cfg, l.amount.cents);
    if (!fee) {
      out.push(
        draft("unexplained_fee", inv.period, l.amount.cents, "medium", `${l.description} is not listed in the lease`, [
          ev({
            label: "Invoice fee line",
            invoiceId: inv.id,
            lineId: l.id,
            expected: usd(0),
            actual: l.amount,
            note: `A ${fmtMoney(l.amount.cents)} ${l.description} matches no fee in the lease. It may be explained by an amendment; please clarify.`,
          }),
        ]),
      );
      continue;
    }
    used.add(fee.id);
    const diff = l.amount.cents - fee.amount.cents;
    if (diff > 0) {
      const section = fee.source?.section;
      out.push(
        draft(
          "unexplained_fee",
          inv.period,
          diff,
          "medium",
          `${l.description} is ${fmtMoney(diff)} above the lease amount`,
          [
            ev({
              label: `Lease ${fee.description.toLowerCase()}`,
              leaseRef: fee.source,
              expected: fee.amount,
              note: section
                ? `Lease ${section} sets ${fee.description.toLowerCase()} at ${fmtMoney(fee.amount.cents)}.`
                : `The lease sets ${fee.description.toLowerCase()} at ${fmtMoney(fee.amount.cents)}.`,
            }),
            ev({
              label: "Invoice fee line",
              invoiceId: inv.id,
              lineId: l.id,
              expected: fee.amount,
              actual: l.amount,
              note: `${l.description} is charged at ${fmtMoney(l.amount.cents)}, ${fmtMoney(diff)} more than the lease. It may be explained by an amendment; please clarify.`,
            }),
          ],
        ),
      );
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// utility_anomaly (low, flag only): > multiplier x trailing mean AND > floor over it. U_t uses the mean when flagged.
// ---------------------------------------------------------------------------------------------
const UTILITY_NAME: Record<string, string> = {
  water: "water",
  electric: "electric",
  gas: "gas",
  trash: "trash",
  internet: "internet",
  other: "utilities",
};

const utilityKind = (l: InvoiceLine): string => l.utilityKind ?? "other";

function kindTotals(inv: Invoice, skip?: Set<string>): Map<string, number> {
  const totals = new Map<string, number>();
  for (const l of inv.lines) {
    if (l.category !== "utility" || skip?.has(l.id)) continue;
    totals.set(utilityKind(l), (totals.get(utilityKind(l)) ?? 0) + l.amount.cents);
  }
  return totals;
}

interface UtilityResult {
  drafts: Draft[];
  /** U_t in cents. */
  expectedCents: number;
}

const prevPeriod = (period: string): string => {
  const y = Number(period.slice(0, 4));
  const m = Number(period.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

function analyzeUtilities(
  inv: Invoice,
  invoices: readonly Invoice[],
  cfg: DetectConfig,
  claimed: Set<string>,
): UtilityResult {
  const result: UtilityResult = { drafts: [], expectedCents: 0 };
  const current = kindTotals(inv, claimed);
  // Baseline: the consecutive calendar months immediately before this one. Any gap -> no baseline.
  const byPeriod = new Map(invoices.map((i) => [i.period, i]));
  const prior: Invoice[] = [];
  let p = inv.period;
  for (let n = 0; n < cfg.utilityLookback; n++) {
    p = prevPeriod(p);
    const found = byPeriod.get(p);
    if (!found) break;
    prior.unshift(found);
  }

  for (const [kind, actual] of current) {
    let expected = actual;
    if (prior.length >= cfg.utilityLookback) {
      const history = prior.map((p) => kindTotals(p).get(kind));
      if (history.every((h): h is number => h !== undefined)) {
        const mean = Math.round(sum(history) / history.length);
        const over = actual - mean;
        if (mean > 0 && actual > cfg.utilityMultiplier * mean && over > cfg.utilityFloorCents) {
          expected = mean;
          const name = UTILITY_NAME[kind] ?? kind;
          const month = monthName(inv.period);
          const line = inv.lines.find(
            (l) => l.category === "utility" && utilityKind(l) === kind && !claimed.has(l.id),
          )!;
          result.drafts.push(
            draft(
              "utility_anomaly",
              inv.period,
              over,
              "low",
              `${month} ${name} is ${(actual / mean).toFixed(1)}x the recent average`,
              [
                ev({
                  label: `Trailing ${cfg.utilityLookback}-month ${name} average`,
                  expected: usd(mean),
                  note: `${prior.map((p, i) => `${monthName(p.period)} ${fmtMoney(history[i]!)}`).join(", ")}: average ${fmtMoney(mean)}.`,
                }),
                ev({
                  label: `${month} ${name} line`,
                  invoiceId: inv.id,
                  lineId: line.id,
                  expected: usd(mean),
                  actual: usd(actual),
                  note: `${month} ${name} is ${fmtMoney(actual)}, ${fmtMoney(over)} above the average. Flagged for review only.`,
                }),
              ],
            ),
          );
        }
      }
    }
    result.expectedCents += expected;
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// missing_concession (high): an active lease concession with no matching credit on the invoice.
// ---------------------------------------------------------------------------------------------
// A concession is treated as recurring only when it is dated (start AND end) or says it is monthly.
// One-time or undated concessions ("one month free") are not assumed to repeat on every invoice.
const MONTHLY_WORDS = /\b(monthly|per month|each month|every month|a month)\b/i;
function activeConcessions(lease: LeaseTerms, period: string) {
  const start = firstDayOfPeriod(period);
  const end = lastDayOfPeriod(period);
  return lease.concessions.filter((c) => {
    const dated = Boolean(c.startDate && c.endDate);
    if (!dated && !MONTHLY_WORDS.test(c.description)) return false;
    return (!c.startDate || c.startDate <= end) && (!c.endDate || c.endDate >= start);
  });
}

function detectMissingConcessions(inv: Invoice, lease: LeaseTerms, expectedCents: number): Draft[] {
  const out: Draft[] = [];
  let credits = sum(
    inv.lines.filter((l) => l.category === "concession" && l.amount.cents < 0).map((l) => -l.amount.cents),
  );
  // A concession applied as a reduced rent line counts as credit: net the rent undercharge against it.
  const rentLines = inv.lines.filter((l) => l.category === "rent");
  if (rentLines.length > 0) credits += Math.max(0, lease.monthlyRent.cents - sum(rentLines.map((l) => l.amount.cents)));
  const month = monthName(inv.period);
  for (const c of activeConcessions(lease, inv.period)) {
    const applied = Math.min(credits, c.amount.cents);
    credits -= applied;
    const missing = c.amount.cents - applied;
    if (missing <= 0) continue;
    const section = c.source?.section;
    out.push(
      draft(
        "missing_concession",
        inv.period,
        missing,
        "high",
        applied === 0
          ? `${month} invoice is missing the ${fmtMoney(c.amount.cents)} lease concession`
          : `${month} invoice is ${fmtMoney(missing)} short on the ${fmtMoney(c.amount.cents)} lease concession`,
        [
          ev({
            label: "Lease concession",
            leaseRef: c.source,
            expected: c.amount,
            note: `${section ? `Lease ${section}` : "The lease"} grants a ${fmtMoney(c.amount.cents)} monthly concession${c.endDate ? ` through ${c.endDate}` : ""}.`,
          }),
          ev({
            label: `${month} invoice`,
            invoiceId: inv.id,
            expected: usd(expectedCents),
            actual: inv.total,
            note:
              applied === 0
                ? `No concession credit line appears on the ${month} invoice.`
                : `Concession credits on the ${month} invoice cover only ${fmtMoney(applied)} of ${fmtMoney(c.amount.cents)}.`,
          }),
        ],
      ),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// runAudit
// ---------------------------------------------------------------------------------------------
export function runAudit(snapshot: HousingSnapshot, options: AuditOptions = {}): AuditResult {
  const cfg: DetectConfig = { ...DEFAULT_CONFIG, ...options.config };
  const lease = snapshot.lease;
  // One invoice per period: the latest postedAt wins; ties go to the later array entry.
  const latest = new Map<string, Invoice>();
  for (const inv of snapshot.invoices) {
    const cur = latest.get(inv.period);
    if (!cur || inv.postedAt >= cur.postedAt) latest.set(inv.period, inv);
  }
  const invoices = [...latest.values()].sort((a, b) => a.period.localeCompare(b.period));

  const drafts: Draft[] = [];
  const months: MonthlyReconciliation[] = [];

  invoices.forEach((inv) => {
    const claimed = new Set<string>();
    const rent = detectRentMismatch(inv, lease, claimed);
    const dups = detectDuplicates(inv, lease, claimed);
    const late = analyzeLateFees(inv, snapshot, claimed);
    const unexplained = detectUnexplained(inv, lease, cfg, claimed, late.explained);
    const util = analyzeUtilities(inv, invoices, cfg, claimed);

    // Reconciliation: E = R + F + U - C ; D = A - E. Tax pass-through lines are taken at face value (unaudited).
    const passThrough = sum(
      inv.lines
        .filter((l) => l.category === "tax")
        .map((l) => l.amount.cents),
    );
    const R = lease.monthlyRent.cents;
    const F = sum(lease.fees.map((f) => f.amount.cents)) + late.legitCents + passThrough;
    const U = util.expectedCents;
    const C = sum(activeConcessions(lease, inv.period).map((c) => c.amount.cents));
    const expected = R + F + U - C;
    months.push({
      period: inv.period,
      rent: usd(R),
      fees: usd(F),
      utilities: usd(U),
      concessions: usd(C),
      expected: usd(expected),
      actual: inv.total,
      discrepancy: usd(inv.total.cents - expected),
    });

    const concessions = detectMissingConcessions(inv, lease, expected);
    drafts.push(...rent, ...dups, ...late.drafts, ...unexplained, ...concessions, ...util.drafts);
  });

  // Stable order: period, then kind order. Array.sort is stable, so within-kind detection order is kept.
  drafts.sort((a, b) => a.period.localeCompare(b.period) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));

  const seen = new Map<string, number>();
  const findings: Finding[] = drafts.map((d) => {
    const base = `f-${d.period}-${d.kind.replace(/_/g, "-")}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { id: n === 1 ? base : `${base}-${n}`, ...d, status: "open" };
  });

  return {
    status: findings.length > 0 ? "issues" : "clean",
    source: snapshot.source,
    generatedAt: snapshot.fetchedAt,
    findings,
    months,
    totalPotential: usd(sum(findings.map((f) => f.recoverable.cents))),
    confirmedSavings: options.confirmedSavings ?? usd(0),
    checked: KIND_ORDER.map((kind) => ({
      rule: RULE[kind],
      label: CHECK_LABEL[kind],
      passed: !findings.some((f) => f.kind === kind),
    })),
  };
}

// Compile-time guarantee that runAudit satisfies the shared seam type.
const _seam: RunAudit = runAudit;
void _seam;
