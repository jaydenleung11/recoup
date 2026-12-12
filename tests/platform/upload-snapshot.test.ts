// T9 / R-EXT-6: with DATA_SOURCE=upload, getSnapshotFor builds the HousingSnapshot from done extraction jobs.
// Proposed contract (builder may adjust with team-lead sign-off):
//   - source "upload"; lease = the done kind:"lease" document with the latest startDate (renewal docs are never the current lease)
//   - invoices = every done invoice, de-duplicated by invoice id, oldest period first
//   - payments = [] (no uploaded document carries payments; nothing is invented); autopayEnabled omitted
//   - no usable lease -> HttpError exactly 409 code "snapshot_incomplete"; never fixture data
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtractedDocument, HousingSnapshot, Invoice, LeaseTerms } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";
import { getSnapshotFor } from "../../lib/http";
import { HousingSnapshotSchema } from "../../lib/schemas";
import { getStore } from "../../lib/store";
import { GET as auditGET } from "../../app/api/audit/route";

const usd = (cents: number) => ({ cents, currency: "USD" as const });
const req = (qs = "") => new Request(`http://test/api/audit${qs}`);

const lease = (id: string, startDate: string, over: Partial<LeaseTerms> = {}): LeaseTerms => ({
  id,
  startDate,
  endDate: `${Number(startDate.slice(0, 4)) + 1}-${startDate.slice(5)}`,
  monthlyRent: usd(250000),
  fees: [{ id: `${id}-fee`, description: "Amenity fee", amount: usd(5000) }],
  concessions: [],
  lateFee: { amount: usd(5000), dueDay: 1, graceDays: 4 },
  managerEmail: "manager@example.test",
  provenance: "uploaded_lease",
  ...over,
});

const invoice = (id: string, period: string, totalCents = 267500): Invoice => ({
  id,
  period,
  postedAt: `${period}-03T12:00:00Z`,
  dueDate: `${period}-01`,
  total: usd(totalCents),
  lines: [{ id: `${id}-rent`, description: "Base rent", amount: usd(totalCents), category: "rent" }],
});

type Seed = { status: "done" | "processing" | "failed"; document?: ExtractedDocument };
async function seed(jobs: Seed[]): Promise<string[]> {
  const store = getStore();
  const ids: string[] = [];
  for (const j of jobs) {
    const id = randomUUID();
    ids.push(id);
    await store.set(`extracted/${id}`, { id, status: j.status, ...(j.document ? { document: j.document } : {}) });
  }
  return ids;
}
const leaseDoc = (l: LeaseTerms, status: Seed["status"] = "done"): Seed => ({
  status,
  document: { kind: "lease", fileName: `${l.id}.pdf`, lease: l, confidence: "high", warnings: [] },
});
const invoiceDoc = (i: Invoice, status: Seed["status"] = "done"): Seed => ({
  status,
  document: { kind: "invoice", fileName: `${i.id}.pdf`, invoice: i, confidence: "high", warnings: [] },
});
const renewalDoc = (l: LeaseTerms): Seed => ({
  status: "done",
  document: { kind: "renewal", fileName: "renewal.pdf", lease: l, confidence: "high", warnings: [] },
});

const clearStore = async () => {
  const store = getStore();
  for (const key of await store.list("")) await store.delete(key);
};
const saved = process.env.DATA_SOURCE;
const setDataSource = (v: string | undefined) => {
  if (v === undefined) delete process.env.DATA_SOURCE;
  else process.env.DATA_SOURCE = v;
};

beforeEach(async () => {
  vi.stubEnv("RECOUP_STORE", "memory");
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
  setDataSource(saved);
});

describe("DATA_SOURCE=upload builds the snapshot from done extraction jobs", () => {
  beforeEach(() => setDataSource("upload"));

  const L = lease("lease-up-1", "2026-01-01");

  it("lease only: a schema-valid snapshot with source upload, the lease unchanged, no invoices or payments", async () => {
    await seed([leaseDoc(L)]);
    const s = await getSnapshotFor(req());
    expect(HousingSnapshotSchema.safeParse(s).success).toBe(true);
    expect(s.source).toBe("upload");
    expect(s.lease).toEqual(L);
    expect(s.invoices).toEqual([]);
    expect(s.payments).toEqual([]);
    expect(Number.isNaN(Date.parse(s.fetchedAt))).toBe(false);
  });

  it("merges the lease with every done invoice, oldest period first", async () => {
    const [i10, i12, i11] = [invoice("inv-10", "2026-10"), invoice("inv-12", "2026-12", 310000), invoice("inv-11", "2026-11")];
    await seed([invoiceDoc(i12), leaseDoc(L), invoiceDoc(i10), invoiceDoc(i11)]);
    const s = await getSnapshotFor(req());
    expect(s.lease).toEqual(L);
    expect(s.invoices).toEqual([i10, i11, i12]);
    expect(HousingSnapshotSchema.safeParse(s).success).toBe(true);
  });

  it("keeps integer cents and uploaded provenance exactly as extracted (nothing recomputed or invented)", async () => {
    await seed([leaseDoc(L), invoiceDoc(invoice("inv-1", "2026-12", 310000))]);
    const s = await getSnapshotFor(req());
    expect(s.lease.provenance).toBe("uploaded_lease");
    expect(s.lease.monthlyRent).toEqual(usd(250000));
    expect(s.invoices[0].total).toEqual(usd(310000));
    for (const line of s.invoices[0].lines) expect(Number.isInteger(line.amount.cents)).toBe(true);
  });

  it("the same invoice uploaded twice appears once", async () => {
    const i = invoice("inv-dup", "2026-12");
    await seed([leaseDoc(L), invoiceDoc(i), invoiceDoc(i)]);
    expect((await getSnapshotFor(req())).invoices).toEqual([i]);
  });

  it.each([
    ["older lease uploaded first", ["old", "new"]],
    ["newer lease uploaded first", ["new", "old"]],
  ])("uses the lease with the latest startDate (%s)", async (_label, order) => {
    const old = lease("lease-old", "2025-01-01", { monthlyRent: usd(240000) });
    const fresh = lease("lease-new", "2026-01-01");
    const docs = { old: leaseDoc(old), new: leaseDoc(fresh) };
    await seed(order.map((k) => docs[k as "old" | "new"]));
    expect((await getSnapshotFor(req())).lease.id).toBe("lease-new");
  });

  it("ignores jobs that are processing or failed", async () => {
    const stale = lease("lease-failed", "2027-01-01");
    await seed([
      leaseDoc(L),
      leaseDoc(stale, "failed"),
      leaseDoc(stale, "processing"),
      invoiceDoc(invoice("inv-p", "2026-12"), "processing"),
      invoiceDoc(invoice("inv-ok", "2026-11")),
    ]);
    const s = await getSnapshotFor(req());
    expect(s.lease.id).toBe("lease-up-1");
    expect(s.invoices.map((i) => i.id)).toEqual(["inv-ok"]);
  });

  it("a renewal document is never used as the current lease", async () => {
    await seed([leaseDoc(L), renewalDoc(lease("lease-renewal", "2027-01-01", { monthlyRent: usd(275000) }))]);
    expect((await getSnapshotFor(req())).lease.id).toBe("lease-up-1");
  });

  it("ignores a stored ingest snapshot/<user>: uploads are the only source", async () => {
    const ingested: HousingSnapshot = { ...loadFixture("clean.snapshot"), source: "live" };
    await getStore().set("snapshot/demo", ingested);
    await seed([leaseDoc(L), invoiceDoc(invoice("inv-1", "2026-12"))]);
    const s = await getSnapshotFor(req());
    expect(s.source).toBe("upload");
    expect(s.lease).toEqual(L);
    expect(s.invoices.map((i) => i.id)).toEqual(["inv-1"]);
  });

  it("a stored ingest snapshot does not rescue a missing lease", async () => {
    await getStore().set("snapshot/demo", { ...loadFixture("clean.snapshot"), source: "live" } satisfies HousingSnapshot);
    await expect(getSnapshotFor(req())).rejects.toMatchObject({ code: "snapshot_incomplete", status: 409 });
  });

  describe("no usable lease: 409 snapshot_incomplete, never fixture data", () => {
    const expectIncomplete = async (qs = "") => {
      await expect(getSnapshotFor(req(qs))).rejects.toMatchObject({ code: "snapshot_incomplete" });
      await expect(getSnapshotFor(req(qs))).rejects.toMatchObject({ status: 409 });
    };

    it("no jobs at all", async () => {
      await expectIncomplete();
    });
    it("invoices but no lease", async () => {
      await seed([invoiceDoc(invoice("inv-1", "2026-12"))]);
      await expectIncomplete();
    });
    it("only a renewal", async () => {
      await seed([renewalDoc(lease("r", "2027-01-01"))]);
      await expectIncomplete();
    });
    it("only a lease that is still processing or failed", async () => {
      await seed([leaseDoc(L, "processing"), leaseDoc(L, "failed")]);
      await expectIncomplete();
    });
    it("a done lease job whose document has no lease", async () => {
      await seed([{ status: "done", document: { kind: "lease", fileName: "x.pdf", confidence: "low", warnings: ["unreadable"] } }]);
      await expectIncomplete();
    });
    it.each(["?fixture=issues", "?fixture=clean"])("%s does not fall back to the demo fixture", async (qs) => {
      await expectIncomplete(qs);
    });

    it("GET /api/audit answers 4xx snapshot_incomplete instead of a fixture audit", async () => {
      const res = await auditGET(req("?fixture=issues"));
      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe("snapshot_incomplete");
    });
  });
});

describe("other modes are unchanged", () => {
  const L = lease("lease-up-1", "2026-01-01");

  it.each([undefined, "fixture"])("fixture mode (DATA_SOURCE=%s) ignores uploaded jobs and returns the fixture", async (ds) => {
    setDataSource(ds);
    await seed([leaseDoc(L), invoiceDoc(invoice("inv-1", "2026-12"))]);
    expect(await getSnapshotFor(req("?fixture=issues"))).toEqual(loadFixture("demo.snapshot"));
    expect(await getSnapshotFor(req("?fixture=clean"))).toEqual(loadFixture("clean.snapshot"));
  });

  it("live mode returns the signed-ingest snapshot, ignoring uploaded jobs", async () => {
    setDataSource("live");
    const ingested: HousingSnapshot = { ...loadFixture("clean.snapshot"), source: "live" };
    await getStore().set("snapshot/demo", ingested);
    await seed([leaseDoc(L), invoiceDoc(invoice("inv-1", "2026-12"))]);
    expect(await getSnapshotFor(req())).toEqual(ingested);
  });
});
