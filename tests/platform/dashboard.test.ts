// N5: DashboardSummary derived from audit + snapshot + threads (never copied from a fixture).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditResult, Finding, InquiryStatus, InquiryThread, Money } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";
import { deriveDashboard } from "../../lib/platform/dashboard";
import { getStore } from "../../lib/store";
import { GET } from "../../app/api/dashboard/route";

const usd = (cents: number): Money => ({ cents, currency: "USD" });

const issues = () => ({
  audit: loadFixture("demo.audit"),
  snapshot: loadFixture("demo.snapshot"),
  threads: loadFixture("demo.inquiries"),
});
const clean = () => ({
  audit: loadFixture("clean.audit"),
  snapshot: loadFixture("clean.snapshot"),
  threads: [] as InquiryThread[],
});

const finding = (id: string, confidence: Finding["confidence"], cents = 1000): Finding => ({
  id,
  kind: "unexplained_fee",
  period: "2026-12",
  recoverable: usd(cents),
  confidence,
  rule: "unexplained_fee.v1",
  title: id,
  evidence: [{ label: "x", note: "x" }],
  status: "open",
});

const withFindings = (findings: Finding[]): AuditResult => ({
  ...loadFixture("clean.audit"),
  status: findings.length ? "issues" : "clean",
  findings,
  totalPotential: usd(findings.reduce((s, f) => s + f.recoverable.cents, 0)),
});

const thread = (id: string, status: InquiryStatus, recovered?: number): InquiryThread => ({
  id,
  findingIds: ["f-x"],
  status,
  to: "renter-demo@example.com",
  subject: "Clarification",
  events: [{ at: "2026-12-07T15:00:00Z", type: "drafted", summary: "drafted" }],
  ...(recovered === undefined ? {} : { recovered: usd(recovered) }),
});

describe("deriveDashboard (pure)", () => {
  it("equals demo.dashboard.json for the issues fixture", () => {
    const { audit, snapshot, threads } = issues();
    expect(deriveDashboard(audit, snapshot, threads)).toEqual(loadFixture("demo.dashboard"));
  });

  it("equals clean.dashboard.json for the clean fixture", () => {
    const { audit, snapshot, threads } = clean();
    expect(deriveDashboard(audit, snapshot, threads)).toEqual(loadFixture("clean.dashboard"));
  });

  it("does not mutate its inputs", () => {
    const { audit, snapshot, threads } = issues();
    const before = JSON.stringify([audit, snapshot, threads]);
    deriveDashboard(audit, snapshot, threads);
    expect(JSON.stringify([audit, snapshot, threads])).toBe(before);
  });

  describe("rentScore = clamp(100 - 7*high - 4*medium - 3*low, 0, 100)", () => {
    const { snapshot } = clean();
    const score = (fs: Finding[]) => deriveDashboard(withFindings(fs), snapshot, []).rentScore;

    it("is 100 with no findings", () => expect(score([])).toBe(100));
    it("subtracts 7 per high", () => expect(score([finding("a", "high"), finding("b", "high")])).toBe(86));
    it("subtracts 4 per medium", () => expect(score([finding("a", "medium")])).toBe(96));
    it("subtracts 3 per low", () => expect(score([finding("a", "low"), finding("b", "low")])).toBe(94));
    it("mixes severities (3 high, 1 medium, 1 low = 72, the demo score)", () => {
      expect(
        score([
          finding("a", "high"),
          finding("b", "high"),
          finding("c", "high"),
          finding("d", "medium"),
          finding("e", "low"),
        ]),
      ).toBe(72);
    });
    it("clamps at 0, never negative", () => {
      const many = Array.from({ length: 20 }, (_, i) => finding(`h${i}`, "high"));
      expect(score(many)).toBe(0);
    });
    it("is an integer in 0..100", () => {
      const s = score([finding("a", "medium"), finding("b", "low")]);
      expect(Number.isInteger(s)).toBe(true);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(100);
    });
  });

  describe("money", () => {
    it("is integer USD cents everywhere", () => {
      const { audit, snapshot, threads } = issues();
      const d = deriveDashboard(audit, snapshot, threads);
      const moneys: Money[] = [
        d.totalHousingSpendYtd,
        d.monthlyRent,
        d.potentialOvercharges,
        d.confirmedSavings,
        ...Object.values(d.currentMonth).filter((v): v is Money => typeof v === "object"),
        ...d.trend.flatMap((t) => [t.actual, t.expected]),
      ];
      for (const m of moneys) {
        expect(m.currency).toBe("USD");
        expect(Number.isInteger(m.cents)).toBe(true);
      }
    });

    it("potentialOvercharges is the audit's totalPotential", () => {
      const { audit, snapshot } = issues();
      const d = deriveDashboard(audit, snapshot, []);
      expect(d.potentialOvercharges).toEqual(audit.totalPotential);
      expect(d.potentialOvercharges.cents).toBe(42500);
    });

    it("monthlyRent comes from the snapshot lease", () => {
      const { audit, snapshot } = issues();
      const bumped = { ...snapshot, lease: { ...snapshot.lease, monthlyRent: usd(260000) } };
      expect(deriveDashboard(audit, bumped, []).monthlyRent).toEqual(usd(260000));
    });

    it("totalHousingSpendYtd sums what was actually charged across the audited months", () => {
      const { audit, snapshot } = issues();
      expect(deriveDashboard(audit, snapshot, []).totalHousingSpendYtd.cents).toBe(
        audit.months.reduce((s, m) => s + m.actual.cents, 0),
      );
    });

    it("currentMonth is the latest audited month and trend lists every audited month", () => {
      const { audit, snapshot } = issues();
      const d = deriveDashboard(audit, snapshot, []);
      expect(d.currentMonth).toEqual(audit.months[audit.months.length - 1]);
      expect(d.trend).toEqual(audit.months.map((m) => ({ period: m.period, actual: m.actual, expected: m.expected })));
      expect(d.streakMonths).toBe(audit.months.length);
    });
  });

  describe("confirmed savings and inquiries come from threads", () => {
    const { audit, snapshot } = issues();
    const derive = (ts: InquiryThread[]) => deriveDashboard(audit, snapshot, ts);

    it("sums recovered cents across threads, not the audit's confirmedSavings", () => {
      expect(derive([]).confirmedSavings).toEqual(usd(0));
      expect(derive([thread("a", "resolved", 18000)]).confirmedSavings).toEqual(usd(18000));
      expect(derive([thread("a", "resolved", 18000), thread("b", "closed", 2500)]).confirmedSavings).toEqual(
        usd(20500),
      );
    });

    it("ignores threads with no recovered amount", () => {
      expect(derive([thread("a", "resolved"), thread("b", "awaiting_response")]).confirmedSavings.cents).toBe(0);
    });

    it("counts non-terminal threads as active inquiries", () => {
      const active: InquiryStatus[] = ["drafted", "approved", "sent", "awaiting_response", "under_review"];
      expect(derive(active.map((s, i) => thread(`t${i}`, s))).activeInquiries).toBe(5);
    });

    it("does not count resolved or closed threads", () => {
      expect(derive([thread("a", "resolved", 100), thread("b", "closed"), thread("c", "sent")]).activeInquiries).toBe(1);
    });

    it("is 0 with no threads", () => {
      expect(derive([]).activeInquiries).toBe(0);
    });
  });
});

describe("GET /api/dashboard", () => {
  const get = (qs = "") => GET(new Request(`http://test/api/dashboard${qs}`));
  const clearStore = async () => {
    const store = getStore();
    for (const key of await store.list("")) await store.delete(key);
  };

  beforeEach(async () => {
    vi.stubEnv("RECOUP_STORE", "memory");
    vi.stubEnv("DATA_SOURCE", "fixture");
    await clearStore();
  });
  afterEach(async () => {
    await clearStore();
    vi.unstubAllEnvs();
  });

  it("?fixture=issues equals demo.dashboard.json", async () => {
    const res = await get("?fixture=issues");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(loadFixture("demo.dashboard"));
  });

  it("?fixture=clean equals clean.dashboard.json", async () => {
    const res = await get("?fixture=clean");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(loadFixture("clean.dashboard"));
  });

  it("is derived: a stored resolved thread with recovered cents raises confirmed savings", async () => {
    await getStore().set("thread/issues/inq-new-resolved", thread("inq-new-resolved", "resolved", 5000));
    const body = await (await get("?fixture=issues")).json();
    expect(body.confirmedSavings).toEqual(usd(23000)); // 18000 demo + 5000 stored
    expect(body.activeInquiries).toBe(2); // resolved adds no active inquiry
  });

  it("is derived: a stored in-flight thread raises the active inquiry count", async () => {
    await getStore().set("thread/issues/inq-new-sent", thread("inq-new-sent", "sent"));
    const body = await (await get("?fixture=issues")).json();
    expect(body.activeInquiries).toBe(3);
    expect(body.confirmedSavings).toEqual(usd(18000));
  });

  it("clean fixture has no demo threads; a stored thread still counts", async () => {
    await getStore().set("thread/clean/inq-clean-1", thread("inq-clean-1", "resolved", 7500));
    await getStore().set("thread/clean/inq-clean-2", thread("inq-clean-2", "awaiting_response"));
    const body = await (await get("?fixture=clean")).json();
    expect(body.confirmedSavings).toEqual(usd(7500));
    expect(body.activeInquiries).toBe(1);
    expect(body.rentScore).toBe(100);
  });

  it("a stored thread wins over the demo fixture thread with the same id", async () => {
    // demo inq-2026-10-water recovered 18000; the stored copy says 12000.
    await getStore().set("thread/issues/inq-2026-10-water", thread("inq-2026-10-water", "resolved", 12000));
    const body = await (await get("?fixture=issues")).json();
    expect(body.confirmedSavings).toEqual(usd(12000));
  });

  it("does not leak between requests (store cleared -> back to the fixture result)", async () => {
    await getStore().set("thread/inq-tmp", thread("inq-tmp", "resolved", 999));
    await clearStore();
    expect(await (await get("?fixture=issues")).json()).toEqual(loadFixture("demo.dashboard"));
  });
});
