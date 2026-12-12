// Fixture integrity: every number in the demo story must tie out. `pnpm fixtures:check` runs this file.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fixtureNames, loadFixture } from "../lib/fixtures";
import type { HousingSnapshot } from "../lib/contracts";

const sumCents = (xs: { cents: number }[]) => xs.reduce((s, x) => s + x.cents, 0);
const FIXTURE_DIR = join(__dirname, "..", "fixtures");

describe("fixtures", () => {
  it.each(fixtureNames)("%s parses through its zod schema", (name) => {
    expect(() => loadFixture(name)).not.toThrow();
  });

  it("every JSON file in fixtures/ is registered in lib/fixtures.ts", () => {
    const files = readdirSync(FIXTURE_DIR)
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.replace(/\.json$/, ""));
    expect(files.sort()).toEqual([...fixtureNames].sort());
  });

  const snapshots: HousingSnapshot[] = [
    loadFixture("demo.snapshot"),
    loadFixture("clean.snapshot"),
    loadFixture("concession.snapshot"),
  ];
  it("every invoice total equals the sum of its lines", () => {
    for (const s of snapshots)
      for (const inv of s.invoices) expect(inv.total.cents, inv.id).toBe(sumCents(inv.lines.map((l) => l.amount)));
  });

  it("all fixtures are marked source: fixture", () => {
    for (const s of snapshots) expect(s.source).toBe("fixture");
    expect(loadFixture("demo.audit").source).toBe("fixture");
    expect(loadFixture("clean.audit").source).toBe("fixture");
    expect(loadFixture("demo.market").source).toBe("fixture");
  });

  it("demo December ties out: actual 310000, expected 267500, discrepancy 42500", () => {
    const dec = loadFixture("demo.snapshot").invoices.find((i) => i.period === "2026-12")!;
    expect(dec.total.cents).toBe(310000);
    const month = loadFixture("demo.audit").months.find((m) => m.period === "2026-12")!;
    expect(month.expected.cents).toBe(267500);
    expect(month.actual.cents).toBe(310000);
    expect(month.discrepancy.cents).toBe(42500);
    expect(month.expected.cents).toBe(
      month.rent.cents + month.fees.cents + month.utilities.cents - month.concessions.cents,
    );
  });

  it("demo audit: five findings summing to 42500, confirmed savings 18000", () => {
    const audit = loadFixture("demo.audit");
    expect(audit.status).toBe("issues");
    expect(audit.findings).toHaveLength(5);
    expect(sumCents(audit.findings.map((f) => f.recoverable))).toBe(42500);
    expect(audit.totalPotential.cents).toBe(42500);
    expect(audit.confirmedSavings.cents).toBe(18000);
    expect(Object.fromEntries(audit.findings.map((f) => [f.kind, f.recoverable.cents]))).toEqual({
      rent_mismatch: 10000,
      duplicate_charge: 5000,
      late_fee_on_time: 5000,
      unexplained_fee: 4500,
      utility_anomaly: 18000,
    });
    for (const m of audit.months.filter((m) => m.period !== "2026-12")) expect(m.discrepancy.cents).toBe(0);
    expect(audit.checked).toHaveLength(6);
    expect(audit.checked.filter((c) => c.passed).map((c) => c.rule)).toEqual(["missing_concession.v1"]);
  });

  it("clean audit has no findings and passes every check", () => {
    const audit = loadFixture("clean.audit");
    expect(audit.status).toBe("clean");
    expect(audit.findings).toHaveLength(0);
    expect(audit.totalPotential.cents).toBe(0);
    expect(audit.checked.every((c) => c.passed)).toBe(true);
    for (const m of audit.months) expect(m.discrepancy.cents).toBe(0);
  });

  it("concession audit has one 30000 missing_concession finding", () => {
    const audit = loadFixture("concession.audit");
    expect(audit.findings.map((f) => [f.kind, f.recoverable.cents, f.confidence])).toEqual([
      ["missing_concession", 30000, "high"],
    ]);
  });

  it("dashboards tie out to snapshots", () => {
    const demo = loadFixture("demo.dashboard");
    expect(demo.potentialOvercharges.cents).toBe(42500);
    expect(demo.confirmedSavings.cents).toBe(18000);
    expect(demo.activeInquiries).toBe(2);
    expect(demo.totalHousingSpendYtd.cents).toBe(sumCents(loadFixture("demo.snapshot").invoices.map((i) => i.total)));
    const clean = loadFixture("clean.dashboard");
    expect(clean.potentialOvercharges.cents).toBe(0);
    expect(clean.rentScore).toBe(100);
    expect(clean.totalHousingSpendYtd.cents).toBe(sumCents(loadFixture("clean.snapshot").invoices.map((i) => i.total)));
  });

  it("inquiries: resolved thread recovered 18000; two active", () => {
    const threads = loadFixture("demo.inquiries");
    expect(threads.map((t) => t.status).sort()).toEqual(["awaiting_response", "resolved", "under_review"]);
    expect(threads.find((t) => t.status === "resolved")!.recovered!.cents).toBe(18000);
  });

  it("market: median 235000, premium 14.9%, 420000/yr", () => {
    const mk = loadFixture("demo.market");
    const asks = mk.comps.map((c) => c.askingRent.cents).sort((a, b) => a - b);
    expect(asks[Math.floor(asks.length / 2)]).toBe(235000);
    expect(mk.medianAsking.cents).toBe(235000);
    expect(mk.premiumVsMedianPct).toBe(14.9);
    expect(
      Math.round(((mk.proposedRenewalRent!.cents - mk.medianAsking.cents) / mk.medianAsking.cents) * 1000) / 10,
    ).toBe(14.9);
    expect(mk.annualizedDifference!.cents).toBe(420000);
  });

  it("renewal totals: 257500 / 280000 / 270000", () => {
    const { expected } = loadFixture("renewal.demo");
    expect(expected.currentMonthlyTotal.cents).toBe(257500);
    expect(expected.proposedMonthlyTotal.cents).toBe(280000);
    expect(expected.annualImpact.cents).toBe(270000);
    expect(expected.rows.map((r) => r.delta.cents)).toEqual([20000, 2500, 0]);
    for (const r of expected.rows) expect(r.delta.cents).toBe(r.proposed.cents - r.current.cents);
  });

  it("no fixture contains real-looking emails or secret-like strings", () => {
    for (const f of readdirSync(FIXTURE_DIR).filter((f) => f.endsWith(".json"))) {
      const text = readFileSync(join(FIXTURE_DIR, f), "utf8");
      for (const email of text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []) expect(email, f).toMatch(/\.example$/);
      expect(text, f).not.toMatch(/sk-|Bearer|token/i);
    }
  });
});
