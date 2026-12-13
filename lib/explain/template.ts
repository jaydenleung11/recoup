// lib/explain/template.ts. Deterministic, grounded fallback used when the LLM is unavailable or fails its checks.
// Every number and date below comes from a finding's evidence or from records the evidence points at.
import type { Finding, FindingKind, HousingSnapshot } from "../contracts";
import { addDays, dateOnly, fmtMoney, monthName, sum, timesPhrase } from "../detect/format";

/** "2026-12-05" -> "December 5, 2026". */
const humanDate = (iso: string): string =>
  `${monthName(iso.slice(0, 7))} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;

const CAUTION: Record<Finding["confidence"], string> = {
  high: "It is worth asking your property manager to clarify.",
  medium: "It may be valid under an amendment, so it is worth asking for clarification.",
  low: "This is flagged for review only; a change in usage could explain it.",
};

/** Document-derived text inserted into an email: no control chars or newlines, no URLs or addresses, capped. */
export function sanitizeInline(text: string, max = 80): string {
  const clean = text
    .replace(/https?:\/\/\S+|www\.\S+/gi, " ")
    .replace(/\S+@\S+/g, " ")
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
    .replace(/"/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > max ? clean.slice(0, max).trim() : clean;
}

/** Plain-English explanation built from the finding's own evidence notes. */
export function explainTemplate(finding: Finding): string {
  const notes = finding.evidence.map((e) => sanitizeInline(e.note, 300)).filter(Boolean);
  const parts = [
    sanitizeInline(finding.title, 200).replace(/[.!]+$/, "") + ".",
    ...notes.map((n) => (/[.!?]$/.test(n) ? n : `${n}.`)),
    CAUTION[finding.confidence],
  ];
  return parts.join(" ");
}

const SUBJECT: Record<FindingKind, (month: string) => string> = {
  rent_mismatch: (m) => `Clarification regarding ${m} rent charges`,
  duplicate_charge: (m) => `Question about a repeated charge on my ${m} invoice`,
  late_fee_on_time: (m) => `Question about a late fee on my ${m} invoice`,
  unexplained_fee: (m) => `Question about a fee on my ${m} invoice`,
  missing_concession: (m) => `Question about my lease concession on the ${m} invoice`,
  utility_anomaly: (m) => `Question about my ${m} utility charge`,
};

function lineDescription(finding: Finding, snapshot: HousingSnapshot, lineId?: string): string | undefined {
  const inv = snapshot.invoices.find((i) => i.id === finding.evidence.find((e) => e.invoiceId)?.invoiceId);
  const d = inv?.lines.find((l) => l.id === lineId)?.description;
  return d === undefined ? undefined : sanitizeInline(d) || undefined;
}

/** One first-person sentence (or two) describing a finding, using only evidence-backed values. */
export function findingSentence(f: Finding, snapshot: HousingSnapshot): string {
  const month = monthName(f.period);
  const leaseEv = f.evidence.find((e) => e.leaseRef || e.label.startsWith("Lease"));
  const section = leaseEv?.leaseRef?.section;
  const inSection = section ? ` (${section})` : "";
  const lines = f.evidence.filter((e) => e.lineId);

  switch (f.kind) {
    case "rent_mismatch": {
      const exp = leaseEv?.expected?.cents ?? f.evidence[0]?.expected?.cents;
      const act = f.evidence[1]?.actual?.cents;
      if (exp === undefined || act === undefined) break;
      return `My lease${inSection} sets my monthly base rent at ${fmtMoney(exp)}, but my ${month} invoice shows a base rent charge of ${fmtMoney(act)}, a difference of ${fmtMoney(act - exp)}.`;
    }
    case "duplicate_charge": {
      const first = lines[0];
      const desc = first && lineDescription(f, snapshot, first.lineId);
      if (!first?.actual || !desc) break;
      return `My ${month} invoice lists "${desc}" ${timesPhrase(lines.length)} at ${fmtMoney(first.actual.cents)} each${section ? `, while my lease${inSection} lists it once` : ""}.`;
    }
    case "late_fee_on_time": {
      const pay = f.evidence.find((e) => e.paymentId);
      const payment = snapshot.payments.find((p) => p.id === pay?.paymentId);
      const lateFee = snapshot.lease.lateFee;
      const amount = sum(lines.map((l) => l.actual?.cents ?? 0));
      if (!payment || !lateFee) break;
      const graceEnd = addDays(payment.dueDate, lateFee.graceDays);
      return `My ${month} invoice includes a ${fmtMoney(amount)} late fee, but my rent payment of ${fmtMoney(payment.amount.cents)} was made on ${humanDate(dateOnly(payment.paidAt))}, within the ${lateFee.graceDays}-day grace period in my lease (late after ${humanDate(graceEnd)}).`;
    }
    case "unexplained_fee": {
      const line = lines[0];
      const desc = line && lineDescription(f, snapshot, line.lineId);
      if (!line?.actual || !desc) break;
      if (leaseEv?.expected && line.expected && leaseEv.expected.cents > 0) {
        return `My ${month} invoice charges "${desc}" at ${fmtMoney(line.actual.cents)}, while my lease${inSection} lists ${fmtMoney(leaseEv.expected.cents)}.`;
      }
      return `My ${month} invoice includes a ${fmtMoney(line.actual.cents)} "${desc}" charge that I cannot find in my lease.`;
    }
    case "missing_concession": {
      const conc = leaseEv?.expected?.cents;
      if (conc === undefined) break;
      const credited = f.recoverable.cents < conc;
      return `My lease${inSection} includes a ${fmtMoney(conc)} monthly concession, but my ${month} invoice ${credited ? `credits only part of it (${fmtMoney(f.recoverable.cents)} is still missing)` : "does not show it as a credit"}.`;
    }
    case "utility_anomaly": {
      const mean = f.evidence[0]?.expected?.cents;
      const actual = f.evidence[1]?.actual?.cents;
      if (mean === undefined || actual === undefined) break;
      const kind = f.title.replace(`${month} `, "").split(" is ")[0] ?? "utility";
      return `My ${month} ${kind} charge is ${fmtMoney(actual)}, compared with an average of ${fmtMoney(mean)} over the previous months.`;
    }
  }
  return `${sanitizeInline(f.title, 200).replace(/[.!]+$/, "")}.`;
}

export interface TemplateDraft {
  subject: string;
  body: string;
  explanation: string;
}

/** A complete, polite, grounded inquiry. Uses "[Your name]" when the renter's name is not known. */
export function draftTemplate(
  findings: readonly Finding[],
  snapshot: HousingSnapshot,
  renterName?: string,
): TemplateDraft {
  const periods = [...new Set(findings.map((f) => f.period))];
  const single = findings.length === 1;
  const month = periods.length === 1 ? monthName(periods[0]!) : undefined;
  const subject = single
    ? SUBJECT[findings[0]!.kind](monthName(findings[0]!.period))
    : month
      ? `Questions about charges on my ${month} invoice`
      : "Questions about charges on my recent invoices";

  const sentences = findings.map((f) => findingSentence(f, snapshot));
  const intro = month
    ? `I am reviewing my ${month} invoice against my lease and have ${single ? "a question" : "a few questions"}.`
    : "I am reviewing my recent invoices against my lease and have a few questions.";
  const list = single ? sentences[0]! : sentences.map((s, i) => `${i + 1}. ${s}`).join("\n");
  const ask = `Could you please clarify ${single ? "this charge" : "these charges"} and, if appropriate, correct ${single ? "it" : "them"} on my account?`;
  const body = ["Hello,", intro, list, ask, `Thank you,\n${renterName?.trim() || "[Your name]"}`].join("\n\n");

  return { subject, body, explanation: findings.map((f) => explainTemplate(f)).join(" ") };
}
