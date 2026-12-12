// lib/detect/format.ts. Pure formatting + string helpers shared by the detectors. No I/O, no Date.now().
import type { Money, Period } from "../contracts";

export const usd = (cents: number): Money => ({ cents, currency: "USD" });

export const sum = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0);

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** "2026-12" -> "December". Falls back to the raw period for malformed input. */
export function monthName(period: Period): string {
  return MONTHS[Number(period.slice(5, 7)) - 1] ?? period;
}

/** 250000 -> "$2,500"; 1250 -> "$12.50"; -3000 -> "-$30". Locale-independent so output is deterministic. */
export function fmtMoney(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const rem = abs % 100;
  return `${sign}$${dollars}${rem ? `.${String(rem).padStart(2, "0")}` : ""}`;
}

/** ISO date or date-time -> "YYYY-MM-DD" (UTC calendar day). */
export const dateOnly = (iso: string): string => iso.slice(0, 10);

export function addDays(date: string, days: number): string {
  const d = new Date(`${dateOnly(date)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const firstDayOfPeriod = (period: Period): string => `${period}-01`;

export function lastDayOfPeriod(period: Period): string {
  const y = Number(period.slice(0, 4));
  const m = Number(period.slice(5, 7));
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

const ORDINAL_WORDS = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth"];
export const ordinalWord = (i: number): string => ORDINAL_WORDS[i] ?? `${ordinal(i + 1)}`;

export function timesPhrase(count: number): string {
  if (count === 2) return "twice";
  if (count === 3) return "three times";
  if (count === 4) return "four times";
  return `${count} times`;
}

/** Lowercase, strip punctuation, collapse whitespace. */
export const normalize = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const STOP_TOKENS = new Set([
  "fee",
  "fees",
  "charge",
  "charges",
  "monthly",
  "the",
  "a",
  "an",
  "of",
  "and",
  "for",
  "per",
  "month",
]);
/** Meaningful words of a description, ignoring generic filler like "fee" and "monthly". */
export const tokens = (s: string): string[] =>
  normalize(s)
    .split(" ")
    .filter((t) => t && !STOP_TOKENS.has(t));
