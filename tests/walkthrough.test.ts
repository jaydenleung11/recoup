import { describe, expect, it } from "vitest";
import { draftFor, findingFor, getInvoice, getRent, SCENARIOS } from "@/components/landing/audit-demo-data";
import { initialAudit, transition, type Action } from "@/components/landing/walkthrough";
import rentDraft from "@/fixtures/demo.draft.json";

function play(...actions: Action[]) {
  return actions.reduce(transition, initialAudit());
}

describe("sample audit evidence", () => {
  it("links the exact invoice line, clause and reviewed draft", () => {
    const { line, source, leaseAmount, finding } = getRent("issues");
    expect(line.amount.cents).toBe(260000);
    expect(source).toMatchObject({
      section: "Section 3.1",
      page: 2,
      excerpt: "Monthly base rent shall be $2,500 through December 2026.",
    });
    expect(leaseAmount.cents).toBe(250000);
    expect(finding!.evidence).toContainEqual(
      expect.objectContaining({ lineId: line.id, actual: line.amount, expected: leaseAmount }),
    );
    expect(finding!.recoverable.cents).toBe(10000);
    expect(draftFor(finding!)).toEqual(rentDraft);
  });
  it("counts the extra amenity fee once and routes all five charges separately", () => {
    const invoice = getInvoice("issues");
    const flags = invoice.lines.flatMap((line) => findingFor("issues", line) ?? []);
    expect(flags).toHaveLength(5);
    expect(flags.reduce((sum, f) => sum + f.recoverable.cents, 0)).toBe(42500);
    for (const flag of flags) {
      expect(draftFor(flag).findingIds).toEqual([flag.id]);
      expect(draftFor(flag).body).not.toContain("undefined");
    }
  });
  it.each(["issues", "clean"] as const)("reconciles each plotted month with the %s statement", (scenario) => {
    for (const point of SCENARIOS[scenario].dashboard.trend) {
      const invoice = getInvoice(scenario, point.period);
      expect(invoice.total).toEqual(point.actual);
      expect(invoice.lines.reduce((sum, l) => sum + l.amount.cents, 0)).toBe(invoice.total.cents);
      expect(invoice.lines.reduce((sum, l) => sum + (findingFor(scenario, l)?.recoverable.cents ?? 0), 0)).toBe(
        point.actual.cents - point.expected.cents,
      );
    }
  });
});

describe("walkthrough controls", () => {
  const start = { type: "start", scenario: "issues", animate: true } as const;
  const tick = { type: "tick" } as const;
  it("stops on review and ignores pending ticks after an interaction", () => {
    expect(play(start, tick).retrieving).toBe(false);
    expect(play(start, tick, tick, tick, tick, tick)).toMatchObject({ step: "review", playing: false });
    expect(play(start, { type: "pause" }, tick, tick)).toMatchObject({
      step: "invoice",
      playing: false,
      retrieving: true,
    });
    expect(
      play(start, tick, { type: "step", step: "history" }, { type: "month", period: "2026-10" }, tick),
    ).toMatchObject({ step: "history", period: "2026-10", playing: false });
  });
  it("plays the portal from the first step and resumes at the PDF after extraction", () => {
    const open = play({ type: "resume" });
    expect(open).toMatchObject({ playing: true, retrieving: true });
    const pdf = transition(open, tick);
    const resumed = transition(transition(pdf, { type: "pause" }), { type: "resume" });
    expect(resumed).toMatchObject({ step: "invoice", retrieving: false });
    expect(transition(resumed, tick).step).toBe("evidence");
  });
  it("starts at the current rent line when replaying the invoice after inspecting another charge", () => {
    const invoice = getInvoice("issues");
    const water = invoice.lines.find((item) => item.utilityKind === "water")!;
    const state = play(
      { type: "select", chargeId: water.id },
      { type: "month", period: "2026-11" },
      { type: "step", step: "invoice" },
      { type: "resume" },
      tick,
      tick,
    );
    expect(state).toMatchObject({ chargeId: getRent("issues").line.id, period: invoice.period, step: "evidence" });
  });
  it("uses a complete static first frame with reduced motion", () => {
    expect(play({ ...start, animate: false }, tick, tick)).toEqual(initialAudit());
  });
  it("keeps a charge through review and clears edits and selection on a scenario switch", () => {
    const line = getInvoice("issues").lines.find((item) => item.utilityKind === "water")!;
    const findingId = findingFor("issues", line)!.id;
    const state = play(
      { type: "select", chargeId: line.id },
      { type: "step", step: "review" },
      { type: "edit", findingId, value: "Updated question" },
    );
    expect(state).toMatchObject({ chargeId: line.id, edits: { [findingId]: "Updated question" } });
    const clean = transition(state, { type: "start", scenario: "clean", animate: false });
    expect(clean).toEqual(initialAudit("clean"));
    expect(getRent("clean").finding).toBeUndefined();
    expect(getInvoice("clean").total.cents).toBe(267600);
  });
});
