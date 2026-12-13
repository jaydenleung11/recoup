// lib/ui.ts. Display helpers for the signed-in screens (Lane 1). Pure formatting; no data fetching.
import type { Confidence, FindingKind, InquiryEvent, InquiryStatus, Money, Period, Provenance } from "./contracts";

export const KIND_LABEL: Record<FindingKind, string> = {
  rent_mismatch: "Rent mismatch",
  duplicate_charge: "Duplicate charge",
  late_fee_on_time: "Late fee on time",
  unexplained_fee: "Unexplained fee",
  missing_concession: "Missing concession",
  utility_anomaly: "Unusual utility charge",
};

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
};

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  bilt_mcp: "From Bilt",
  uploaded_lease: "From your lease",
  uploaded_invoice: "From your invoice",
  fixture: "Demo data",
};

/** Status colors are fixed and always paired with a text label (never color alone). */
export type Tone = "neutral" | "info" | "good" | "warning" | "serious" | "critical";
export const TONE_COLOR: Record<Tone, string> = {
  neutral: "#9c9c9c",
  info: "#257de0",
  good: "#0aac23",
  warning: "#fbb315",
  serious: "#f18a59",
  critical: "#dc3c3d",
};

export const INQUIRY_STATUS: Record<InquiryStatus, { label: string; tone: Tone }> = {
  drafted: { label: "Draft", tone: "neutral" },
  approved: { label: "Approved", tone: "info" },
  sent: { label: "Sent", tone: "info" },
  awaiting_response: { label: "Awaiting reply", tone: "warning" },
  under_review: { label: "Under review", tone: "warning" },
  resolved: { label: "Resolved", tone: "good" },
  closed: { label: "Closed", tone: "neutral" },
  failed: { label: "Failed to send", tone: "critical" },
};

/** Statuses the renter can set by hand; the rest are driven by sending. */
export const MANUAL_STATUSES: InquiryStatus[] = ["awaiting_response", "under_review", "resolved", "closed"];
export const ACTIVE_STATUSES: InquiryStatus[] = ["drafted", "approved", "sent", "awaiting_response", "under_review"];

export const EVENT_LABEL: Record<InquiryEvent["type"], string> = {
  drafted: "Drafted",
  approved: "Approved by you",
  sent: "Sent",
  reply: "Reply received",
  followup: "Follow-up",
  status_change: "Status updated",
  note: "Note",
};

/** "$2,500" for whole dollars, "$2,500.50" otherwise. */
export function fmt(m: Money): string {
  const whole = m.cents % 100 === 0;
  return (m.cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: m.currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/** "+$100", "−$20", "$0". */
export function fmtSigned(m: Money): string {
  if (m.cents === 0) return fmt(m);
  const abs = fmt({ ...m, cents: Math.abs(m.cents) });
  return `${m.cents > 0 ? "+" : "−"}${abs}`;
}

export function money(cents: number): Money {
  return { cents, currency: "USD" };
}

export function sumMoney(items: Money[]): Money {
  return money(items.reduce((s, m) => s + m.cents, 0));
}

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
];

/** "2026-12" -> "December 2026". Falls back to the input for anything unexpected. */
export function formatPeriod(p: Period): string {
  const m = /^(\d{4})-(\d{2})$/.exec(p);
  if (!m) return p;
  const name = MONTHS[Number(m[2]) - 1];
  return name ? `${name} ${m[1]}` : p;
}

/** "2026-12" -> "Dec". */
export function formatPeriodShort(p: Period): string {
  const m = /^(\d{4})-(\d{2})$/.exec(p);
  const name = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return name ? name.slice(0, 3) : p;
}

/** "2026-12-07" (date only) -> "Dec 7, 2026". Date-only strings are read as calendar dates, not shifted by time zone. */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(dateOnly ? { timeZone: "UTC" } : {}),
  });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function looksLikeEmail(s: string): boolean {
  return EMAIL_RE.test(s.trim());
}

/** Parses a typed dollar amount ("180", "$1,250.50") into integer cents; null when invalid or not positive. */
export function parseDollars(input: string): number | null {
  const cleaned = input.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const cents = Math.round(Number(cleaned) * 100);
  return cents > 0 && cents <= 100_000_000 ? cents : null;
}
