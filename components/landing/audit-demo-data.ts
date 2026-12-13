// This module only imports fictional, static records. The public walkthrough has no API client.
import audit from "@/fixtures/demo.audit.json";
import dashboard from "@/fixtures/demo.dashboard.json";
import rentDraft from "@/fixtures/demo.draft.json";
import snapshot from "@/fixtures/demo.snapshot.json";
import cleanAudit from "@/fixtures/clean.audit.json";
import cleanDashboard from "@/fixtures/clean.dashboard.json";
import cleanSnapshot from "@/fixtures/clean.snapshot.json";
import type { Finding } from "@/lib/contracts";
import { fmt, money } from "@/lib/ui";

export const SCENARIOS = {
  issues: { audit, dashboard, snapshot },
  clean: { audit: cleanAudit, dashboard: cleanDashboard, snapshot: cleanSnapshot },
};
export type Scenario = keyof typeof SCENARIOS;
export type DemoFinding = Finding;
export type DemoInvoice = (typeof snapshot.invoices)[number];
export type DemoLine = DemoInvoice["lines"][number];
export const usd = (value: { cents: number }) => fmt(money(value.cents));

export function getInvoice(scenario: Scenario, period = dashboard.currentMonth.period) {
  return SCENARIOS[scenario].snapshot.invoices.find((invoice) => invoice.period === period)!;
}

export function getRent(scenario: Scenario) {
  const invoice = getInvoice(scenario);
  const line = invoice.lines.find((item) => item.category === "rent")!;
  const finding = findingFor(scenario, line);
  const lease = SCENARIOS[scenario].snapshot.lease;
  const source = finding?.evidence.find((e) => e.leaseRef)?.leaseRef ?? lease.rentSource;
  return { invoice, line, finding, source, leaseAmount: lease.monthlyRent };
}

export function findingFor(scenario: Scenario, line: DemoLine) {
  // A duplicate references both occurrences. Only the additional line is flagged.
  // JSON literal types are widened at import. The fixtures test checks this contract.
  const findings = SCENARIOS[scenario].audit.findings as Finding[];
  return findings.find((finding) => finding.evidence.filter((item) => item.lineId).at(-1)?.lineId === line.id);
}

export function draftFor(finding: DemoFinding) {
  if (rentDraft.findingIds.includes(finding.id)) return rentDraft;
  const questions: Record<string, string> = {
    duplicate_charge:
      "My lease (Section 4.2) lists one $50 monthly amenity fee, but my December invoice shows the fee twice. Could you please clarify the second charge and correct it if it was added by mistake?",
    late_fee_on_time:
      "My December rent was paid by autopay on December 1, within the grace period in Section 5.1 of my lease, but a $50 late fee was posted on December 6. Could you please clarify why it was charged and, if appropriate, remove it?",
    unexplained_fee:
      "My December invoice includes a $45 administrative fee that I can’t find in my lease. Could you point me to the relevant terms or let me know if there is an amendment I should have?",
    utility_anomaly:
      "My December water charge is $280, compared with about $100 in recent months. Could you share the meter readings or billing details behind it?",
  };
  const line = getInvoice("issues").lines.find((item) => findingFor("issues", item)?.id === finding.id)!;
  return {
    findingIds: [finding.id],
    to: snapshot.lease.managerEmail,
    subject: "Question about my December " + line.description.toLowerCase() + " charge",
    body: "Hello,\n\n" + questions[finding.kind] + "\n\nThank you,\nAlex Demo",
  };
}
