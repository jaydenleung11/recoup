// lib/detect. Lane 3 owns. PURE, deterministic audit: six detectors + E = R + F + U - C, D = A - E.
// Must reproduce fixtures/*.audit.json exactly (ignoring generatedAt).
import type { AuditResult, HousingSnapshot } from "../contracts";
import type { CompareRenewal, RunAudit } from "../seams";
import { loadFixture } from "../fixtures";
import { NotImplemented, isFixtureMode } from "../errors";

const sameInvoices = (a: HousingSnapshot, b: HousingSnapshot) =>
  a.lease.id === b.lease.id && JSON.stringify(a.invoices) === JSON.stringify(b.invoices);

/** Stub: in fixture mode, returns the golden audit for whichever fixture snapshot was passed in. */
export const runAudit: RunAudit = (snapshot) => {
  if (!isFixtureMode()) throw new NotImplemented(3, "runAudit (deterministic detectors)");
  const pairs = [
    ["demo.snapshot", "demo.audit"],
    ["clean.snapshot", "clean.audit"],
    ["concession.snapshot", "concession.audit"],
  ] as const;
  for (const [snap, audit] of pairs) {
    if (sameInvoices(snapshot, loadFixture(snap))) return loadFixture(audit) satisfies AuditResult;
  }
  return loadFixture("demo.audit");
};

export const compareRenewal: CompareRenewal = (_current, _proposed) => {
  if (!isFixtureMode()) throw new NotImplemented(3, "compareRenewal");
  return loadFixture("renewal.demo").expected;
};
