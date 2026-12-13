import { expect, it } from "vitest";
import { evaluateExample, sample, due, leaseAmount, lateFee } from "@/components/landing/agent-simulation";
import { SCENARIOS } from "@/components/landing/audit-demo-data";

it("uses only the two selected checks and leaves the sample audit intact", () => {
  const result = evaluateExample(sample);
  expect(result.total.cents).toBe(15000);
  expect(result.message).toContain("$2,600");
  expect(result.message).toContain("Section 5.1");
  expect(SCENARIOS.issues.audit.totalPotential.cents).toBe(42500);
});

it("includes the final grace day, then drops the late fee from the draft", () => {
  expect(due).toBe(5);
  expect(evaluateExample({ ...sample, day: due }).fee.cents).toBe(lateFee.amount.cents);
  const next = evaluateExample({ ...sample, day: due + 1 });
  expect(next.fee.cents).toBe(0);
  expect(next.message).not.toContain("late fee");
  expect(next.message).toContain("Section 3.1");
});

it("changes only the simulated inquiry when the rent matches and skips an empty draft", () => {
  const rent = leaseAmount.cents;
  expect(evaluateExample({ rent, day: 1 }).message).not.toContain("Section 3.1");
  expect(evaluateExample({ rent, day: 6 }).message).toBe("");
  expect(sample.rent).toBe(260000);
});
