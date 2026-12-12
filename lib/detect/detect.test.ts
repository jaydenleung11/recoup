import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { HousingSnapshot, Invoice, InvoiceLine, LeaseTerms } from "../contracts";
import { loadFixture } from "../fixtures";
import { AuditResultSchema } from "../schemas";
import { compareRenewal, confirmedSavingsFrom, runAudit } from ".";

const demo = () => loadFixture("demo.snapshot");
const cents = (n: number) => ({ cents: n, currency: "USD" as const });
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const dec = (s: HousingSnapshot): Invoice => s.invoices.find((i) => i.period === "2026-12")!;
const line = (inv: Invoice, id: string): InvoiceLine => inv.lines.find((l) => l.id === id)!;
const retotal = (inv: Invoice) => {
  inv.total = cents(sum(inv.lines.map((l) => l.amount.cents)));
};
const kinds = (s: HousingSnapshot) => runAudit(s).findings.map((f) => f.kind);

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

describe("golden audits (fixtures are the oracle)", () => {
  it("demo: five December anomalies, $425", () => {
    const confirmedSavings = confirmedSavingsFrom(loadFixture("demo.inquiries"));
    expect(runAudit(demo(), { confirmedSavings })).toEqual(loadFixture("demo.audit"));
  });
  it("clean: clean bill of health", () => {
    expect(runAudit(loadFixture("clean.snapshot"))).toEqual(loadFixture("clean.audit"));
  });
  it("concession: one missing $300 concession", () => {
    expect(runAudit(loadFixture("concession.snapshot"))).toEqual(loadFixture("concession.audit"));
  });
  it("renewal comparison", () => {
    const r = loadFixture("renewal.demo");
    expect(compareRenewal(r.current, r.proposed)).toEqual(r.expected);
  });
  it("every output satisfies the AuditResult schema", () => {
    for (const n of ["demo", "clean", "concession"] as const) {
      expect(() => AuditResultSchema.parse(runAudit(loadFixture(`${n}.snapshot`)))).not.toThrow();
    }
  });
});

describe("reconciliation", () => {
  it("December discrepancy equals the sum of findings; earlier months tie out", () => {
    const a = runAudit(demo());
    const month = a.months.find((m) => m.period === "2026-12")!;
    expect(month.discrepancy.cents).toBe(42500);
    expect(a.findings.reduce((s, f) => s + f.recoverable.cents, 0)).toBe(month.discrepancy.cents);
    for (const m of a.months.filter((m) => m.period !== "2026-12")) expect(m.discrepancy.cents).toBe(0);
    for (const m of a.months)
      expect(m.expected.cents).toBe(m.rent.cents + m.fees.cents + m.utilities.cents - m.concessions.cents);
  });
  it("an under-billed month yields a negative discrepancy and no finding", () => {
    const s = demo();
    line(dec(s), "inv-2026-12-rent").amount = cents(240000);
    retotal(dec(s));
    const a = runAudit(s);
    expect(a.findings.map((f) => f.kind)).not.toContain("rent_mismatch");
    expect(a.checked.find((c) => c.rule === "rent_mismatch.v1")!.passed).toBe(true);
    expect(a.months.find((m) => m.period === "2026-12")!.discrepancy.cents).toBe(42500 - 20000);
  });
  it("tax and other pass-through lines are taken at face value, not flagged", () => {
    const s = loadFixture("clean.snapshot");
    const inv = dec(s);
    inv.lines.push({ id: "inv-2026-12-tax", description: "Local tax", amount: cents(1200), category: "tax" });
    retotal(inv);
    const a = runAudit(s);
    expect(a.status).toBe("clean");
    expect(a.months.at(-1)!.discrepancy.cents).toBe(0);
  });
});

describe("purity and determinism", () => {
  it("does not mutate its input and is repeatable", () => {
    const s = deepFreeze(demo());
    const first = runAudit(s);
    expect(runAudit(s)).toEqual(first);
  });
  it("does not depend on invoice order", () => {
    const s = demo();
    const shuffled = { ...s, invoices: [...s.invoices].reverse() };
    expect(runAudit(shuffled)).toEqual(runAudit(s));
  });
  it("non-test detector code never imports fixtures", () => {
    const dir = __dirname;
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))) {
      expect(readFileSync(join(dir, f), "utf8"), f).not.toMatch(/from\s+["'][^"']*fixtures/);
    }
  });
});

describe("late_fee_on_time", () => {
  const set = (paidAt: string) => {
    const s = demo();
    s.payments.find((p) => p.id === "pay-2026-12")!.paidAt = paidAt;
    return s;
  };
  it("flags a payment on the last day of the grace period", () => {
    expect(kinds(set("2026-12-05T23:00:00Z"))).toContain("late_fee_on_time");
  });
  it("accepts the fee when the payment really was late, and counts it as expected", () => {
    const a = runAudit(set("2026-12-06T09:00:00Z"));
    expect(a.findings.map((f) => f.kind)).not.toContain("late_fee_on_time");
    expect(a.findings.some((f) => f.title.startsWith("Late fee"))).toBe(false);
    const m = a.months.find((m) => m.period === "2026-12")!;
    expect(m.fees.cents).toBe(7500 + 5000);
    expect(m.discrepancy.cents).toBe(42500 - 5000);
  });
  it("is inconclusive (no finding) when no payment record exists", () => {
    const s = demo();
    s.payments = s.payments.filter((p) => p.id !== "pay-2026-12");
    expect(kinds(s)).not.toContain("late_fee_on_time");
  });
  it("without a lease late-fee clause the late fee is an unexplained fee instead", () => {
    const s = demo();
    delete (s.lease as Partial<LeaseTerms>).lateFee;
    const a = runAudit(s);
    expect(a.findings.map((f) => f.kind)).not.toContain("late_fee_on_time");
    expect(a.findings.find((f) => f.title === "Late fee is not listed in the lease")?.confidence).toBe("medium");
  });
});

describe("duplicate_charge", () => {
  it("counts every extra copy", () => {
    const s = demo();
    dec(s).lines.push({
      id: "inv-2026-12-amenity-3",
      description: "Amenity fee",
      amount: cents(5000),
      category: "fee",
    });
    retotal(dec(s));
    const f = runAudit(s).findings.find((f) => f.kind === "duplicate_charge")!;
    expect(f.recoverable.cents).toBe(10000);
    expect(f.title).toBe("Amenity fee appears three times on the December invoice");
  });
  it("allows as many copies as the lease lists", () => {
    const s = demo();
    s.lease.fees.push({ id: "fee-amenity-2", description: "Amenity fee", amount: cents(5000) });
    expect(kinds(s)).not.toContain("duplicate_charge");
  });
  it("treats the same charge worded differently as a duplicate", () => {
    const s = demo();
    line(dec(s), "inv-2026-12-amenity-2").description = "Monthly amenity FEE";
    const f = runAudit(s).findings.find((f) => f.kind === "duplicate_charge")!;
    expect(f.recoverable.cents).toBe(5000);
  });
  it("does not call a split rent a duplicate", () => {
    const s = loadFixture("clean.snapshot");
    const inv = dec(s);
    const rent = line(inv, "inv-2026-12-rent");
    rent.amount = cents(125000);
    inv.lines.push({ ...rent, id: "inv-2026-12-rent-2" });
    expect(runAudit(s).status).toBe("clean");
  });
  it("does not also report a duplicated unexplained fee as two separate overcharges of the same dollars", () => {
    const s = demo();
    dec(s).lines.push({
      id: "inv-2026-12-admin-2",
      description: "Administrative fee",
      amount: cents(4500),
      category: "fee",
    });
    retotal(dec(s));
    s.payments.find((p) => p.id === "pay-2026-12")!.amount = cents(309500); // renter paid the whole invoice
    const a = runAudit(s);
    const total = a.findings.reduce((x, f) => x + f.recoverable.cents, 0);
    // 4500 (first admin, unexplained) + 4500 (extra copy, duplicate) on top of the original five findings
    expect(total).toBe(42500 + 4500);
    expect(a.months.find((m) => m.period === "2026-12")!.discrepancy.cents).toBe(total);
  });
});

describe("unexplained_fee", () => {
  it("matches a lease fee despite filler words and casing", () => {
    const s = demo();
    line(dec(s), "inv-2026-12-amenity").description = "MONTHLY amenity Fee";
    expect(
      runAudit(s)
        .findings.filter((f) => f.kind === "unexplained_fee")
        .map((f) => f.title),
    ).toEqual(["Administrative fee is not listed in the lease"]);
  });
  it("vague descriptions must match exactly", () => {
    const s = demo();
    s.lease.fees.push({ id: "fee-proc", description: "Processing fee", amount: cents(4500) });
    line(dec(s), "inv-2026-12-admin").description = "Admin processing fee";
    expect(runAudit(s).findings.map((f) => f.kind)).toContain("unexplained_fee");
  });
  it("flags a documented fee charged above its lease amount", () => {
    const s = demo();
    line(dec(s), "inv-2026-12-pet").amount = cents(3500);
    retotal(dec(s));
    const f = runAudit(s).findings.find((f) => f.title === "Pet rent is $10 above the lease amount")!;
    expect(f.kind).toBe("unexplained_fee");
    expect(f.recoverable.cents).toBe(1000);
    expect(f.confidence).toBe("medium");
  });
  it("gives each finding a unique id", () => {
    const s = demo();
    dec(s).lines.push({ id: "inv-2026-12-valet", description: "Valet trash", amount: cents(2500), category: "fee" });
    retotal(dec(s));
    const ids = runAudit(s).findings.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("f-2026-12-unexplained-fee-2");
  });
});

describe("utility_anomaly", () => {
  const withWater = (decCents: number, dropSep = false) => {
    const s = demo();
    if (dropSep) s.invoices = s.invoices.filter((i) => i.period !== "2026-09");
    line(dec(s), "inv-2026-12-water").amount = cents(decCents);
    retotal(dec(s));
    return s;
  };
  const util = (s: HousingSnapshot) => runAudit(s).findings.find((f) => f.kind === "utility_anomaly");
  it("needs three prior months", () => {
    expect(util(withWater(28000, true))).toBeUndefined();
  });
  it("does not flag exactly 1.5x the mean", () => {
    expect(util(withWater(15000))).toBeUndefined();
  });
  it("does not flag when the excess is not above the $50 floor", () => {
    const s = demo();
    for (const [id, c] of [
      ["inv-2026-09-water", 2000],
      ["inv-2026-10-water", 2000],
      ["inv-2026-11-water", 2000],
    ] as const) {
      const inv = s.invoices.find((i) => i.id === id.slice(0, 11))!;
      line(inv, id).amount = cents(c);
      retotal(inv);
    }
    line(dec(s), "inv-2026-12-water").amount = cents(7000); // 3.5x but exactly $50 over
    retotal(dec(s));
    expect(util(s)).toBeUndefined();
    line(dec(s), "inv-2026-12-water").amount = cents(7001);
    retotal(dec(s));
    expect(util(s)?.recoverable.cents).toBe(5001);
  });
  it("is flag-only: low confidence", () => {
    expect(util(demo())?.confidence).toBe("low");
  });
});

describe("missing_concession", () => {
  const conc = () => loadFixture("concession.snapshot");
  it("reports a partial credit as a shortfall", () => {
    const s = conc();
    const inv = dec(s);
    inv.lines.push({
      id: "inv-c-2026-12-conc",
      description: "Rent concession credit",
      amount: cents(-10000),
      category: "concession",
    });
    retotal(inv);
    const f = runAudit(s).findings[0]!;
    expect(f.kind).toBe("missing_concession");
    expect(f.recoverable.cents).toBe(20000);
    expect(f.title).toBe("December invoice is $200 short on the $300 lease concession");
  });
  it("ignores concessions outside their dates", () => {
    const s = conc();
    s.lease.concessions[0]!.endDate = "2026-11-30";
    const a = runAudit(s);
    expect(a.findings).toHaveLength(0);
    expect(a.months.find((m) => m.period === "2026-12")!.concessions.cents).toBe(0);
  });
});

describe("confirmedSavingsFrom", () => {
  it("sums only resolved threads", () => {
    expect(confirmedSavingsFrom(loadFixture("demo.inquiries")).cents).toBe(18000);
    expect(confirmedSavingsFrom([]).cents).toBe(0);
  });
});

describe("compareRenewal", () => {
  const base = () => loadFixture("renewal.demo");
  it("handles added fees, removed fees, falling rent, and a negative annual impact", () => {
    const { current, proposed } = base();
    proposed.monthlyRent = cents(240000);
    proposed.fees = [{ id: "fee-parking", description: "Parking", amount: cents(10000) }];
    const r = compareRenewal(current, proposed);
    expect(r.rows.map((x) => [x.term, x.delta.cents])).toEqual([
      ["Base rent", -10000],
      ["Amenity fee", -5000],
      ["Pet rent", -2500],
      ["Parking", 10000],
    ]);
    expect(r.proposedMonthlyTotal.cents).toBe(250000);
    expect(r.annualImpact.cents).toBe((250000 - 257500) * 12);
    expect(r.changedClauses.map((c) => c.summary)).toEqual([
      "Base rent falls from $2,500 to $2,400.",
      "Amenity fee removed (was $50 per month).",
      "Pet rent removed (was $25 per month).",
      "Parking added at $100 per month.",
    ]);
  });
  it("reports a changed late-fee clause", () => {
    const { current, proposed } = base();
    proposed.lateFee = { amount: cents(7500), dueDay: 1, graceDays: 2 };
    expect(compareRenewal(current, proposed).changedClauses.at(-1)!.summary).toBe(
      "Late fee changes from $50 after 4 grace days to $75 after 2 grace days.",
    );
  });
});

describe("review fixes", () => {
  const lateLine = (id: string, c = 5000, category: InvoiceLine["category"] = "fee"): InvoiceLine => ({
    id,
    description: "Late fee",
    amount: cents(c),
    category,
  });
  const clean = () => loadFixture("clean.snapshot");
  const withLate = (s: HousingSnapshot, ...ls: InvoiceLine[]) => {
    dec(s).lines.push(...ls);
    retotal(dec(s));
    return s;
  };
  const total = (s: HousingSnapshot) => runAudit(s).totalPotential.cents;

  it("never claims the same line in two findings (duplicate late fee on an on-time month)", () => {
    const s = withLate(clean(), lateLine("l1"), lateLine("l2"));
    s.lease.lateFee = { amount: cents(5000), dueDay: 1, graceDays: 4 };
    expect(total(s)).toBe(10000);
  });

  it("one-time or undated concession is not flagged on every invoice", () => {
    const s = loadFixture("concession.snapshot");
    delete s.lease.concessions[0]!.startDate;
    delete s.lease.concessions[0]!.endDate;
    expect(runAudit(s).findings).toHaveLength(0);
    s.lease.concessions[0]!.description = "Monthly rent credit";
    expect(kinds(s)).toContain("missing_concession");
  });
  it("a concession applied as reduced rent is not flagged", () => {
    const s = loadFixture("concession.snapshot");
    const inv = dec(s);
    const rent = inv.lines.find((l) => l.category === "rent")!;
    rent.amount = cents(rent.amount.cents - 30000);
    retotal(inv);
    expect(runAudit(s).findings).toHaveLength(0);
  });

  it("split payments covering the invoice by grace still flag; partial payments do not", () => {
    const s = demo();
    const pay = s.payments.find((p) => p.id === "pay-2026-12")!;
    pay.amount = cents(150000);
    s.payments.push({ ...pay, id: "pay-2026-12b", amount: cents(155000) });
    expect(kinds(s)).toContain("late_fee_on_time");
    const p = demo();
    p.payments.find((x) => x.id === "pay-2026-12")!.amount = cents(150000);
    expect(kinds(p)).not.toContain("late_fee_on_time");
  });

  it("does not compare rent after the lease end date", () => {
    const s = clean();
    const inv = dec(s);
    s.lease.endDate = "2026-11-30";
    line(inv, "inv-2026-12-rent").amount = cents(line(inv, "inv-2026-12-rent").amount.cents + 10000);
    retotal(inv);
    expect(kinds(s)).not.toContain("rent_mismatch");
  });

  it("caps a genuinely late fee at the lease amount and flags the excess", () => {
    const s = demo();
    s.payments.find((p) => p.id === "pay-2026-12")!.paidAt = "2026-12-10T09:00:00Z";
    line(dec(s), "inv-2026-12-late").amount = cents(15000);
    retotal(dec(s));
    const a = runAudit(s);
    const f = a.findings.find((f) => f.title === "Late fee is $100 above the lease amount")!;
    expect(f.kind).toBe("unexplained_fee");
    expect(f.recoverable.cents).toBe(10000);
    expect(a.months.find((m) => m.period === "2026-12")!.fees.cents).toBe(7500 + 5000);
  });

  it("an 'other' admin fee is audited, and counts as a discrepancy", () => {
    const s = withLate(clean(), { id: "adm", description: "Administrative fee", amount: cents(4000), category: "other" });
    const a = runAudit(s);
    expect(a.findings.map((f) => f.kind)).toEqual(["unexplained_fee"]);
    expect(a.months.at(-1)!.discrepancy.cents).toBe(4000);
  });
  it("an 'other' late fee with no lease clause is flagged", () => {
    const s = withLate(clean(), lateLine("l1", 5000, "other"));
    delete (s.lease as Partial<LeaseTerms>).lateFee;
    expect(kinds(s)).toEqual(["unexplained_fee"]);
  });

  it("audits one invoice per period (latest postedAt)", () => {
    const s = demo();
    const copy = structuredClone(dec(s));
    copy.id = "dup-dec";
    copy.postedAt = "2026-12-03T00:00:00Z";
    s.invoices.push(copy);
    const a = runAudit(s);
    expect(a.totalPotential.cents).toBe(42500);
    expect(a.months.filter((m) => m.period === "2026-12")).toHaveLength(1);
  });

  it("treats a payment one UTC day after grace end as ambiguous: no late_fee_on_time finding", () => {
    const s = demo();
    s.payments.find((p) => p.id === "pay-2026-12")!.paidAt = "2026-12-06T01:00:00Z";
    expect(kinds(s)).not.toContain("late_fee_on_time");
  });

  it("utility baseline needs consecutive months", () => {
    const s = demo();
    const nov = s.invoices.find((i) => i.period === "2026-11")!;
    nov.period = "2026-10"; // gap: Oct x2, no Nov
    const a = runAudit(s);
    expect(a.findings.some((f) => f.kind === "utility_anomaly")).toBe(false);
  });
  it("same-amount utility or tax lines are not duplicates", () => {
    const s = clean();
    withLate(s, { id: "t1", description: "Tax", amount: cents(500), category: "tax" }, { id: "t2", description: "Tax", amount: cents(500), category: "tax" });
    expect(kinds(s)).not.toContain("duplicate_charge");
  });

  it("a lease fee 'Parking' does not explain 'Parking violation' at a different amount", () => {
    const s = clean();
    s.lease.fees.push({ id: "fee-park", description: "Parking", amount: cents(10000) });
    // reconcile expected: add the fee line too so only the violation is anomalous
    withLate(s, { id: "pk", description: "Parking", amount: cents(10000), category: "fee" }, { id: "pv", description: "Parking violation", amount: cents(7500), category: "fee" });
    const a = runAudit(s);
    expect(a.findings.map((f) => f.title)).toEqual(["Parking violation is not listed in the lease"]);
  });

  it("renewal that drops a recurring concession shows the impact", () => {
    const { current, proposed } = loadFixture("renewal.demo");
    current.concessions = [{ id: "c", description: "Monthly credit", amount: cents(20000), startDate: "2026-01-01", endDate: "2026-12-31" }];
    proposed.concessions = [];
    const r = compareRenewal(current, proposed);
    expect(r.annualImpact.cents).toBe((proposed.monthlyRent.cents + proposed.fees.reduce((x, f) => x + f.amount.cents, 0) - (current.monthlyRent.cents + current.fees.reduce((x, f) => x + f.amount.cents, 0) - 20000)) * 12);
    expect(r.changedClauses.at(-1)!.summary).toBe("Monthly concession removed (was $200 per month).");
  });
});
