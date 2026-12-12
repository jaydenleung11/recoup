// lib/platform/dashboard.ts (Lane 2, node N5). DashboardSummary derived deterministically from audit + snapshot + threads.
import type { AuditResult, DashboardSummary, HousingSnapshot, InquiryStatus, InquiryThread, Money } from "../contracts";

const usd = (cents: number): Money => ({ cents, currency: "USD" });
// A failed thread (the send failed) is not an active inquiry: nothing is outstanding with the property manager.
const TERMINAL: InquiryStatus[] = ["resolved", "closed", "failed"];
const PENALTY = { high: 7, medium: 4, low: 3 } as const;

/** Due date one month after the latest invoice's due date (day clamped to the month length). */
function nextPaymentDue(snapshot: HousingSnapshot): string | undefined {
  const last = snapshot.invoices[snapshot.invoices.length - 1]?.dueDate;
  const m = last && /^(\d{4})-(\d{2})-(\d{2})$/.exec(last);
  if (!m) return undefined;
  const year = Number(m[1]);
  const month = Number(m[2]); // 1-based; as a 0-based index this is already the next month
  const day = Number(m[3]);
  const ny = month === 12 ? year + 1 : year;
  const nm = month === 12 ? 1 : month + 1;
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(day, dim)).padStart(2, "0")}`;
}

/**
 * Open threads, counting one per finding: a thread whose audit findings are all already covered by an earlier open
 * thread is a duplicate. Threads that cover no finding in this audit have no key to dedupe on and each count.
 */
function countActive(audit: AuditResult, threads: InquiryThread[]): number {
  const known = new Set(audit.findings.map((f) => f.id));
  const covered = new Set<string>();
  let n = 0;
  for (const t of threads) {
    if (TERMINAL.includes(t.status)) continue;
    const ids = t.findingIds.filter((id) => known.has(id));
    if (ids.length > 0 && ids.every((id) => covered.has(id))) continue;
    ids.forEach((id) => covered.add(id));
    n++;
  }
  return n;
}

/** PURE. rentScore = clamp(100 - 7*high - 4*medium - 3*low, 0, 100). */
export function deriveDashboard(
  audit: AuditResult,
  snapshot: HousingSnapshot,
  threads: InquiryThread[],
): DashboardSummary {
  const penalty = audit.findings.reduce((s, f) => s + PENALTY[f.confidence], 0);
  const months = audit.months;
  const due = nextPaymentDue(snapshot);
  return {
    totalHousingSpendYtd: usd(months.reduce((s, m) => s + m.actual.cents, 0)),
    currentMonth: months[months.length - 1],
    monthlyRent: snapshot.lease.monthlyRent,
    potentialOvercharges: audit.totalPotential,
    confirmedSavings: usd(threads.reduce((s, t) => s + (t.recovered?.cents ?? 0), 0)),
    activeInquiries: countActive(audit, threads),
    ...(due ? { nextPaymentDue: due } : {}),
    trend: months.map((m) => ({ period: m.period, actual: m.actual, expected: m.expected })),
    rentScore: Math.min(100, Math.max(0, 100 - penalty)),
    streakMonths: months.length,
  };
}
