// lib/explain/grounding.ts. PURE checks applied to every piece of LLM output before it reaches the renter.
//  1. Grounding: every dollar amount and date in the text must appear in the findings' evidence.
//  2. Language: no legal claims, threats, accusations, or mention of Recoup.
// Claude explains and drafts; it never introduces a number or date of its own.
import type { Finding, HousingSnapshot } from "../contracts";
import { addDays, fmtMoney } from "../detect/format";

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const MONTH_ALT = "January|February|March|April|May|June|July|August|September|October|November|December";
const SHORT_ALT = "Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec";

const NUM = "(\\d{1,3}(?:,\\d{3})+|\\d+)";
const SUFFIX = "(?:\\s?(thousand|million)\\b|([km])(?![a-z]))?";
// "$2,500", "$50k", "USD 2,600", "260 dollars". Groups: 1-4 sign form, 5-8 word form.
const AMOUNT_RE = new RegExp(
  `(?:(?:\\$|US\\$|\\bUSD\\s?)\\s?${NUM}(?:\\.(\\d{1,2}))?${SUFFIX}|\\b${NUM}(?:\\.(\\d{1,2}))?\\s?(?:dollars?|bucks|USD)\\b)`,
  "gi",
);
const ISO_RE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
const NUMERIC_DATE_RE = /\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/g;
const ALL_MONTHS = `${MONTH_ALT}|${SHORT_ALT}`;
const DAY_FIRST_RE = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${ALL_MONTHS})\\.?(?:,?\\s+(\\d{4}))?\\b`,
  "gi",
);
const TEXT_DATE_RE = new RegExp(
  `\\b(${ALL_MONTHS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`,
  "gi",
);
const MONTH_YEAR_RE = new RegExp(`\\b(${ALL_MONTHS})\\.?,?\\s+(\\d{4})\\b`, "gi");
const PERCENT_RE = /(\d+(?:\.\d+)?)\s?(?:%|percent\b|per cent\b)/gi;
const RELATIVE_RE =
  /\bwithin\s+(?:the\s+next\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|fourteen|thirty)\s+(?:business\s+|calendar\s+|working\s+)?(?:days?|weeks?|hours?|months?)\b/gi;
const WORD_NUMS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fourteen: 14, thirty: 30,
};

const monthIndex = (name: string): number => {
  const lower = name.toLowerCase();
  const i = MONTHS.findIndex((m) => m === lower || m.startsWith(lower.slice(0, 3)));
  return i + 1;
};
const pad = (n: number | string): string => String(n).padStart(2, "0");

/** Replace every match with spaces (so later patterns cannot re-read it) and report each match. */
function consume(text: string, re: RegExp, on: (m: RegExpMatchArray) => void): string {
  return text.replace(re, (...args) => {
    const full = args[0] as string;
    const groups = args.slice(0, -2).filter((x) => typeof x === "string" || x === undefined) as (string | undefined)[];
    on(groups as unknown as RegExpMatchArray);
    return " ".repeat(full.length);
  });
}

function amountCents(m: (string | undefined)[]): number {
  const whole = m[1] ?? m[5]!;
  const fracRaw = m[1] !== undefined ? m[2] : m[6];
  const word = (m[3] ?? "").toLowerCase();
  const letter = (m[4] ?? "").toLowerCase();
  const mult = word === "million" || letter === "m" ? 1_000_000 : word === "thousand" || letter === "k" ? 1000 : 1;
  const dollars = Number(whole.replace(/,/g, ""));
  const frac = fracRaw ? Number(fracRaw.padEnd(2, "0")) : 0;
  return (dollars + frac / 100) * mult * 100;
}

/** "$2,500" -> 250000, "$12.50" -> 1250, "260 dollars" -> 26000, "$50k" -> 5000000. */
export function extractAmounts(text: string): number[] {
  const out: number[] = [];
  consume(text, AMOUNT_RE, (m) => out.push(Math.round(amountCents(m))));
  return out;
}

export interface TextDates {
  /** Full dates, "YYYY-MM-DD". */
  full: string[];
  /** Month and day without a year, "MM-DD". */
  monthDay: string[];
  /** Month and year, "YYYY-MM". */
  monthYear: string[];
}

/** Reads every date form and returns the text with those spans blanked out. */
function scanDates(text: string): { dates: TextDates; rest: string } {
  const dates: TextDates = { full: [], monthDay: [], monthYear: [] };
  let rest = consume(text, ISO_RE, (m) => dates.full.push(`${m[1]}-${m[2]}-${m[3]}`));
  rest = consume(rest, NUMERIC_DATE_RE, (m) => {
    const y = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
    dates.full.push(`${y}-${pad(m[1]!)}-${pad(m[2]!)}`);
  });
  const put = (mon: string, day: string, year?: string) => {
    const mm = pad(monthIndex(mon));
    if (year) dates.full.push(`${year}-${mm}-${pad(day)}`);
    else dates.monthDay.push(`${mm}-${pad(day)}`);
  };
  rest = consume(rest, DAY_FIRST_RE, (m) => put(m[2]!, m[1]!, m[3]));
  rest = consume(rest, TEXT_DATE_RE, (m) => put(m[1]!, m[2]!, m[3]));
  rest = consume(rest, MONTH_YEAR_RE, (m) => dates.monthYear.push(`${m[2]}-${pad(monthIndex(m[1]!))}`));
  return { dates, rest };
}

export function extractDates(text: string): TextDates {
  return scanDates(text).dates;
}

/** Digit runs of 2+ digits left in `text`, as numbers ("1,000" -> 1000). */
const bigNumbers = (text: string): number[] =>
  [...text.matchAll(/\d[\d,]*\d/g)].map((m) => Number(m[0].replace(/,/g, ""))).filter((n) => !Number.isNaN(n));

/** Text with every amount and date blanked out. */
const withoutMoneyAndDates = (text: string): string =>
  consume(scanDates(text).rest, AMOUNT_RE, () => undefined);

export interface Facts {
  amounts: Set<number>;
  /** Full ISO dates. */
  dates: Set<string>;
  monthDays: Set<string>;
  monthYears: Set<string>;
  /** Plain numbers (grace days, section numbers) taken from structured evidence labels, never from excerpts. */
  numbers: Set<number>;
}

function addNumbers(facts: Facts, text: string | undefined): void {
  if (!text) return;
  for (const n of bigNumbers(withoutMoneyAndDates(text))) facts.numbers.add(n);
}

function addIso(facts: Facts, iso: string | undefined): void {
  if (!iso) return;
  const day = iso.slice(0, 10);
  facts.dates.add(day);
  facts.monthDays.add(day.slice(5));
  facts.monthYears.add(day.slice(0, 7));
}

/**
 * Everything an LLM is allowed to quote for these findings. Amounts and dates come only from structured fields
 * (Money values, record dates). Free text (titles, notes, excerpts) never adds amounts or dates, because it
 * originates from untrusted documents.
 */
export function factsFor(findings: readonly Finding[], snapshot: HousingSnapshot): Facts {
  const facts: Facts = {
    amounts: new Set(),
    dates: new Set(),
    monthDays: new Set(),
    monthYears: new Set(),
    numbers: new Set(),
  };
  let total = 0;
  const grace = snapshot.lease.lateFee?.graceDays;
  if (grace !== undefined) facts.numbers.add(grace);
  for (const f of findings) {
    total += f.recoverable.cents;
    facts.amounts.add(f.recoverable.cents);
    facts.monthYears.add(f.period);
    addNumbers(facts, f.title);
    for (const e of f.evidence) {
      addNumbers(facts, e.label);
      addNumbers(facts, e.note);
      addNumbers(facts, e.leaseRef?.section);
      for (const m of [e.expected, e.actual]) if (m) facts.amounts.add(Math.abs(m.cents));
      if (e.expected && e.actual) facts.amounts.add(Math.abs(e.actual.cents - e.expected.cents));
      const inv = e.invoiceId ? snapshot.invoices.find((i) => i.id === e.invoiceId) : undefined;
      if (inv) {
        addIso(facts, inv.dueDate);
        addIso(facts, inv.postedAt);
        facts.monthYears.add(inv.period);
        const l = e.lineId ? inv.lines.find((x) => x.id === e.lineId) : undefined;
        if (l) {
          facts.amounts.add(Math.abs(l.amount.cents));
          // Same-description lines on other invoices (e.g. the trailing months behind a utility average).
          for (const other of snapshot.invoices)
            for (const ol of other.lines)
              if (ol.description === l.description) facts.amounts.add(Math.abs(ol.amount.cents));
        }
      }
      const pay = e.paymentId ? snapshot.payments.find((p) => p.id === e.paymentId) : undefined;
      if (pay) {
        addIso(facts, pay.dueDate);
        addIso(facts, pay.paidAt);
        facts.amounts.add(pay.amount.cents);
        if (grace !== undefined) addIso(facts, addDays(pay.dueDate, grace));
      }
    }
  }
  if (findings.length > 1) facts.amounts.add(total);
  addIso(facts, snapshot.lease.startDate);
  addIso(facts, snapshot.lease.endDate);
  return facts;
}

export interface Check {
  ok: boolean;
  problems: string[];
}

/** Every amount, date, percentage, deadline and stray number in `text` must be backed by `facts`. */
export function checkGrounding(text: string, facts: Facts): Check {
  const problems: string[] = [];
  for (const c of new Set(extractAmounts(text))) {
    if (!facts.amounts.has(c)) problems.push(`The amount ${fmtMoney(c)} does not appear in the evidence.`);
  }
  const { dates: d, rest: afterDates } = scanDates(text);
  for (const x of new Set(d.full))
    if (!facts.dates.has(x)) problems.push(`The date ${x} does not appear in the evidence.`);
  for (const x of new Set(d.monthDay))
    if (!facts.monthDays.has(x)) problems.push(`The date ${x} (month-day) does not appear in the evidence.`);
  for (const x of new Set(d.monthYear))
    if (!facts.monthYears.has(x)) problems.push(`The month ${x} does not appear in the evidence.`);

  let rest = consume(afterDates, AMOUNT_RE, () => undefined);
  rest = consume(rest, PERCENT_RE, (m) => {
    if (!facts.numbers.has(Number(m[1]))) problems.push(`The percentage ${m[1]}% does not appear in the evidence.`);
  });
  rest = consume(rest, RELATIVE_RE, (m) => {
    const n = WORD_NUMS[m[1]!.toLowerCase()] ?? Number(m[1]);
    if (!facts.numbers.has(n)) problems.push(`The time frame "${m[0]}" does not appear in the evidence.`);
  });
  for (const n of new Set(bigNumbers(rest)))
    if (!facts.numbers.has(n)) problems.push(`The number ${n} does not appear in the evidence.`);
  return { ok: problems.length === 0, problems };
}

const FORBIDDEN: readonly [RegExp, string][] = [
  [/\brecoup\b/i, "mentions Recoup"],
  [
    /\b(illegal\w*|unlawful\w*|violat\w*|fraud\w*|scam\w*|steal\w*|stole\w*|theft|extort\w*|gouging|overcharg\w*|breach\w*)/i,
    "makes an accusation or legal claim",
  ],
  [
    /\b(lawsuit\w*|su(?:e|ed|es|ing)|attorney\w*|lawyer\w*|legal action|legal remed\w+|legal rights?|small claims|court\w*|tenant board|housing authority)\b/i,
    "refers to legal action",
  ],
  [/\b(demand\w*|or else|will be forced|escalat\w*|report you|withhold\w*)/i, "sounds like a threat or demand"],
  [
    new RegExp(
      `\\bdeadline\\w*|\\bby\\s+(?:the\\s+)?(?:${ALL_MONTHS})\\b|\\bby\\s+\\d{1,4}[/-]\\d{1,2}|\\bwithin\\s+(?:the\\s+next\\s+)?(?:\\d+|one|two|three|four|five|six|seven|ten|fourteen|thirty)\\s+(?:business\\s+|calendar\\s+|working\\s+)?(?:days?|weeks?|hours?)\\b`,
      "i",
    ),
    "sets a deadline",
  ],
  [/\b(guarantee\w*|definitely|clearly wrong|certainly)\b/i, "overstates certainty"],
];

/** Language guardrails: potential discrepancy, please clarify. No legal claims, threats, deadlines or brand mentions. */
export function checkLanguage(text: string): Check {
  const problems = FORBIDDEN.filter(([re]) => re.test(text)).map(([, why]) => `The text ${why}.`);
  return { ok: problems.length === 0, problems };
}
