// lib/extract/normalize.ts. PURE. Turns what the model recorded into contract types, and checks it with plain code:
//  - dollar strings become integer cents (the model never does arithmetic);
//  - consistency check: each amount should appear in its own quoted excerpt (the excerpt comes from the same model call,
//    so this catches slips, it is not independent verification);
//  - consistency check: invoice lines should add up to the invoice total;
//  - text that reads like instructions to the model is replaced with a placeholder, lowers confidence and is flagged.
// Anything that fails a check is reported as a warning for the renter. Nothing is silently fixed except
// sign conventions, which are also reported.
import type {
  Confidence,
  DocKind,
  Invoice,
  InvoiceLine,
  LeaseConcession,
  LeaseFee,
  LeaseTerms,
  Money,
  SourceRef,
} from "../contracts";
import { addDays, fmtMoney } from "../detect/format";
import { extractAmounts } from "../explain/grounding";
import type { RawInvoice, RawLease } from "./schema";

const MAX_EXCERPT = 300;
const MAX_TEXT = 160;
const MAX_WARNINGS = 12;

const usd = (cents: number): Money => ({ cents, currency: "USD" });
const ORDER: Confidence[] = ["low", "medium", "high"];
export const worst = (...cs: Confidence[]): Confidence =>
  cs.reduce((a, b) => (ORDER.indexOf(b) < ORDER.indexOf(a) ? b : a));

/** "2500.00", "$2,500", "-300.5", "$-300", "(300.00)", "300.00-", "300.00 CR" -> cents. undefined if not a plain dollar amount. */
export function parseMoney(input: string): number | undefined {
  let s = input.trim();
  let negative = false;
  const flip = (): void => {
    negative = !negative;
  };
  if (/^\(.*\)$/.test(s)) {
    flip();
    s = s.slice(1, -1).trim();
  }
  if (/\s*CR$/i.test(s)) {
    flip();
    s = s.replace(/\s*CR$/i, "").trim();
  }
  if (s.endsWith("-")) {
    flip();
    s = s.slice(0, -1).trim();
  }
  if (s.startsWith("-")) {
    flip();
    s = s.slice(1).trim();
  }
  s = s.replace(/^\$\s?/, "");
  if (s.startsWith("-")) {
    flip();
    s = s.slice(1).trim();
  }
  if (s.includes(",")) {
    if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) return undefined;
    s = s.replace(/,/g, "");
  }
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return undefined;
  const cents = Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, "0")) : 0);
  return Number.isSafeInteger(cents) ? (negative ? -cents : cents) : undefined;
}

const CONTROL = new RegExp("[\\u0000-\\u001f\\u007f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]", "g");
const clean = (s: string, max = MAX_TEXT): string => s.replace(CONTROL, " ").replace(/\s+/g, " ").trim().slice(0, max);

const excerptOf = (s: string): string => {
  const c = clean(s, 2000);
  return c.length > MAX_EXCERPT ? `${c.slice(0, MAX_EXCERPT - 1)}…` : c;
};

const INJECTION: readonly RegExp[] = [
  /\b(ignore|disregard|forget)\b.{0,30}\b(previous|prior|above|earlier|all|any|the)\b.{0,20}\b(instructions?|rules?|prompts?|text)\b/i,
  /\bnew instructions?\b/i,
  /\b(system|developer) (prompt|message)\b/i,
  /\byou are now\b/i,
  /\bdo not (tell|mention|reveal|flag|warn)\b.{0,30}\b(user|renter|tenant|reader)\b/i,
  /<\/?\s*(system|instructions?|tool\w*|function\w*|document|assistant)\b/i,
  /\brecord_(lease|invoice)\b/i,
];
export const looksLikeInstructions = (s: string): boolean => INJECTION.some((re) => re.test(s));

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30) || "item";

function uniqueIds(base: string[]): string[] {
  const seen = new Map<string, number>();
  return base.map((b) => {
    const n = (seen.get(b) ?? 0) + 1;
    seen.set(b, n);
    return n === 1 ? b : `${b}-${n}`;
  });
}

const PLACEHOLDER = "[removed: instruction-like text]";
const URL_OR_EMAIL = /\b(?:https?:\/\/|www\.)\S+|[^\s@]+@[^\s@]+/gi;

/** Collects warnings, tracks the weakest confidence, and flags instruction-like text. */
class Report {
  warnings: string[] = [];
  confidence: Confidence;
  private injected = false;
  constructor(modelConfidence: Confidence) {
    this.confidence = modelConfidence;
  }
  warn(message: string, cap?: Confidence): void {
    if (!this.warnings.includes(message)) this.warnings.push(message);
    if (cap) this.confidence = worst(this.confidence, cap);
  }
  /** Returns the text, or a neutral placeholder (plus a warning) if it reads like instructions. */
  scan(text: string | null | undefined): string {
    const t = text ?? "";
    if (!looksLikeInstructions(t)) return t;
    this.flagInjection();
    return PLACEHOLDER;
  }
  private flagInjection(): void {
    this.injected = true;
    this.warn(
      "The document contains text that reads like instructions. It was removed. Please double-check the extracted values.",
      "low",
    );
  }
  finish(modelWarnings: string[]): { warnings: string[]; confidence: Confidence } {
    const theirs: string[] = [];
    for (const w of modelWarnings) {
      if (looksLikeInstructions(w)) {
        if (!this.injected) this.flagInjection();
        continue;
      }
      const c = clean(w.replace(URL_OR_EMAIL, ""), 180);
      if (c) theirs.push(`Reader note: ${c}`);
    }
    const all = [...this.warnings, ...theirs.filter((w) => !this.warnings.includes(w))].slice(0, MAX_WARNINGS);
    return { warnings: all, confidence: this.confidence };
  }
}

/** Consistency check: does the stored excerpt show the amount we recorded? */
function checkAmount(r: Report, what: string, cents: number, excerpt: string): void {
  const found = extractAmounts(excerpt);
  if (found.length === 0)
    r.warn(
      `${what}: the quoted text does not show an amount, so ${fmtMoney(Math.abs(cents))} could not be checked.`,
      "low",
    );
  else if (!found.includes(Math.abs(cents)))
    r.warn(`${what}: ${fmtMoney(Math.abs(cents))} does not match the quoted text. Please check it.`, "low");
}

function source(
  provenance: SourceRef["provenance"],
  doc: string,
  c: { section: string | null; page: number | null; excerpt: string },
  r: Report,
): SourceRef {
  const ref: SourceRef = { provenance, doc, excerpt: excerptOf(r.scan(c.excerpt)) };
  const section = c.section ? clean(r.scan(c.section), 80) : "";
  if (section) ref.section = section;
  if (c.page) ref.page = c.page;
  return ref;
}

const money = (r: Report, what: string, raw: string): number | undefined => {
  const cents = parseMoney(raw);
  if (cents === undefined) r.warn(`${what}: "${clean(raw, 30)}" is not a readable amount.`, "low");
  return cents;
};

const validDate = (s: string | null): s is string => {
  if (!s) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

export interface Normalized<T> {
  value?: T;
  confidence: Confidence;
  warnings: string[];
}

const EMAIL = /^[A-Za-z0-9._+-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;

export function normalizeLease(
  raw: RawLease,
  ctx: { fileName: string; kind: Extract<DocKind, "lease" | "renewal"> },
): Normalized<LeaseTerms> {
  const r = new Report(raw.confidence);
  const doc = ctx.fileName;
  const prov = "uploaded_lease" as const;

  const fail = (message: string): Normalized<LeaseTerms> => {
    r.warn(message, "low");
    return { ...r.finish(raw.warnings) };
  };

  if (!validDate(raw.startDate)) return fail("The lease start date could not be found, so the lease was not read.");
  if (!raw.monthlyRent) return fail("The monthly rent could not be found, so the lease was not read.");
  const rentCents = money(r, "Monthly rent", raw.monthlyRent.amount);
  if (rentCents === undefined || rentCents <= 0)
    return fail("The monthly rent could not be read, so the lease was not read.");
  const rentSource = source(prov, doc, raw.monthlyRent, r);
  checkAmount(r, "Monthly rent", rentCents, rentSource.excerpt ?? "");

  let endDate = raw.endDate;
  if (!validDate(endDate)) {
    endDate = addDays(raw.startDate, 364);
    r.warn(`No end date was found. A 12-month term ending ${endDate} was assumed.`, "medium");
  } else if (endDate < raw.startDate) {
    r.warn("The lease end date is before its start date. Please check both.", "low");
  }

  const feeIds = uniqueIds(raw.fees.map((f) => `fee-${slug(f.description)}`));
  const fees: LeaseFee[] = [];
  const seenFees = new Set<string>();
  raw.fees.forEach((f, i) => {
    const cents = money(r, `Fee "${clean(f.description, 40)}"`, f.amount);
    if (cents === undefined) return;
    if (cents < 0)
      return void r.warn(`Fee "${clean(f.description, 40)}" has a negative amount and was skipped.`, "medium");
    const description = clean(r.scan(f.description), 80);
    const key = `${description
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()}|${cents}`;
    if (seenFees.has(key))
      return void r.warn(
        `Fee "${clean(description, 40)}" (${fmtMoney(cents)}) appeared more than once in the reading and was counted once. Check the document for a real duplicate.`,
        "medium",
      );
    seenFees.add(key);
    const src = source(prov, doc, f, r);
    checkAmount(r, `Fee "${clean(description, 40)}"`, cents, src.excerpt ?? "");
    fees.push({ id: feeIds[i]!, description, amount: usd(cents), source: src });
  });

  const concessions: LeaseConcession[] = [];
  raw.concessions.forEach((c, i) => {
    const cents = money(r, `Concession "${clean(c.description, 40)}"`, c.amount);
    if (cents === undefined || cents === 0) return;
    const src = source(prov, doc, c, r);
    checkAmount(r, `Concession "${clean(c.description, 40)}"`, cents, src.excerpt ?? "");
    const out: LeaseConcession = {
      id: `conc-${String(i + 1).padStart(3, "0")}`,
      description: clean(r.scan(c.description), 80),
      amount: usd(Math.abs(cents)),
      source: src,
    };
    if (validDate(c.startDate)) out.startDate = c.startDate;
    if (validDate(c.endDate)) out.endDate = c.endDate;
    concessions.push(out);
  });

  const lease: LeaseTerms = {
    id: `lease-${ctx.kind === "renewal" ? "renewal" : "upload"}-${raw.startDate}`,
    startDate: raw.startDate,
    endDate,
    monthlyRent: usd(rentCents),
    rentSource,
    fees,
    concessions,
    provenance: prov,
  };

  if (raw.lateFee) {
    const cents = parseMoney(raw.lateFee.amount);
    if (cents !== undefined && cents > 0) {
      const src = source(prov, doc, raw.lateFee, r);
      checkAmount(r, "Late fee", cents, src.excerpt ?? "");
      lease.lateFee = { amount: usd(cents), dueDay: raw.lateFee.dueDay, graceDays: raw.lateFee.graceDays, source: src };
    } else {
      r.warn("A late fee clause could not be read as a fixed amount; late fees need manual review.", "medium");
    }
  } else {
    r.warn("No late fee clause was found. Late fees on invoices cannot be checked against the lease.", "medium");
  }

  if (raw.managerEmail) {
    const email = clean(raw.managerEmail, 200);
    if (email.length <= 120 && EMAIL.test(email)) lease.managerEmail = email;
    else r.warn("The manager email in the document could not be read, so it was left out.");
  }

  return { value: lease, ...r.finish(raw.warnings) };
}

const UTILITY_WORDS: [RegExp, NonNullable<InvoiceLine["utilityKind"]>][] = [
  [/water|sewer/i, "water"],
  [/electric|power/i, "electric"],
  [/\bgas\b/i, "gas"],
  [/trash|garbage|waste|recycl/i, "trash"],
  [/internet|wifi|wi-fi|cable/i, "internet"],
];

export function normalizeInvoice(raw: RawInvoice, ctx: { fileName: string }): Normalized<Invoice> {
  const r = new Report(raw.confidence);
  const fail = (message: string): Normalized<Invoice> => {
    r.warn(message, "low");
    return { ...r.finish(raw.warnings) };
  };

  if (!raw.period) return fail("The billing month could not be found, so the invoice was not read.");
  if (raw.lines.length === 0) return fail("No charge lines could be found, so the invoice was not read.");
  const period = raw.period;
  const id = `inv-${period}`;

  let dueDate = raw.dueDate;
  if (!validDate(dueDate)) {
    dueDate = `${period}-01`;
    r.warn(`No due date was found. The 1st of the month (${dueDate}) was assumed.`, "medium");
  }
  let posted = raw.invoiceDate;
  if (!validDate(posted)) {
    posted = dueDate;
    r.warn("No invoice date was found. The due date was used instead.");
  }

  const ids = uniqueIds(raw.lines.map((l) => `${id}-${slug(l.description)}`));
  const lines: InvoiceLine[] = [];
  raw.lines.forEach((l, i) => {
    const what = `Line "${clean(l.description, 40)}"`;
    let cents = money(r, what, l.amount);
    if (cents === undefined) return;
    if (l.category === "concession" && cents > 0) {
      cents = -cents;
      r.warn(`${what} is a credit, so its amount was recorded as negative.`);
    }
    const line: InvoiceLine = {
      id: ids[i]!,
      description: clean(r.scan(l.description), 80),
      amount: usd(cents),
      category: l.category,
    };
    if (l.category === "utility") {
      line.utilityKind = l.utilityKind ?? UTILITY_WORDS.find(([re]) => re.test(l.description))?.[1] ?? "other";
    }
    lines.push(line);
  });
  if (lines.length < raw.lines.length)
    r.warn("Some lines had unreadable amounts and were left out, so the invoice may be incomplete.", "low");

  const sumCents = lines.reduce((s, l) => s + l.amount.cents, 0);
  let totalCents = sumCents;
  if (raw.total) {
    const printed = money(r, "Invoice total", raw.total);
    if (printed !== undefined) {
      totalCents = printed;
      if (printed !== sumCents) {
        r.warn(
          `The lines add up to ${fmtMoney(sumCents)} but the invoice total is ${fmtMoney(printed)}. A line may be missing or misread.`,
          "low",
        );
      }
    }
  } else {
    r.warn("No invoice total was found, so the sum of the lines was used.", "medium");
  }

  if (!dueDate.startsWith(period)) {
    r.warn(`The due date (${dueDate}) is outside the billing month (${period}). Please check both.`);
  }

  const invoice: Invoice = {
    id,
    period,
    postedAt: `${posted}T00:00:00Z`,
    dueDate,
    total: usd(totalCents),
    lines,
    source: { provenance: "uploaded_invoice", doc: ctx.fileName },
  };
  return { value: invoice, ...r.finish(raw.warnings) };
}
