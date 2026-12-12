// lib/explain. Lane 3 owns. Claude explains findings and drafts inquiries; never decides anomalies or amounts.
// Grounding check: every amount and date in LLM output must appear in the evidence (retry once, else template).
import type { DraftInquiry, ExplainFinding } from "../seams";
import { loadFixture } from "../fixtures";
import { NotImplemented, isFixtureMode } from "../errors";

export const explainFinding: ExplainFinding = async (finding, _snapshot) => {
  if (!isFixtureMode()) throw new NotImplemented(3, "explainFinding");
  const explanations = loadFixture("explanations.demo");
  return explanations[finding.id] ?? `${finding.title}. Review the evidence before contacting management.`;
};

export const draftInquiry: DraftInquiry = async (findings, _snapshot) => {
  if (!isFixtureMode()) throw new NotImplemented(3, "draftInquiry");
  const draft = loadFixture("demo.draft");
  return { ...draft, findingIds: findings.length ? findings.map((f) => f.id) : draft.findingIds };
};
