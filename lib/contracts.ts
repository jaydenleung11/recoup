// lib/contracts.ts. FROZEN. Change only via PR + team ping. Money is integer cents.
export type Money = { cents: number; currency: "USD" };
export type ISODate = string; // "2026-12-01"
export type ISODateTime = string; // "2026-12-01T09:30:00Z"
export type Period = string; // "2026-12"

export type DataSource = "fixture" | "live" | "upload";
export type Provenance = "bilt_mcp" | "uploaded_lease" | "uploaded_invoice" | "fixture";

/** Pointer back to the document or MCP record a fact came from (powers "View evidence"). */
export interface SourceRef {
  provenance: Provenance;
  doc?: string; // file name or MCP tool name
  section?: string; // e.g. "Section 3.1"
  page?: number;
  excerpt?: string; // verbatim snippet, <= 300 chars
}

// ---------- Housing data (Lane 3 owns the normalizer; announce any change) ----------
export interface LeaseFee { id: string; description: string; amount: Money; source?: SourceRef }
export interface LeaseConcession {
  id: string; description: string; amount: Money; startDate?: ISODate; endDate?: ISODate; source?: SourceRef;
}
export interface LeaseTerms {
  id: string;
  startDate: ISODate;
  endDate: ISODate;
  monthlyRent: Money;
  rentSource?: SourceRef;
  fees: LeaseFee[]; // documented recurring fees (amenity, pet, parking...)
  concessions: LeaseConcession[]; // documented discounts/credits
  lateFee?: { amount: Money; dueDay: number; graceDays: number; source?: SourceRef };
  managerEmail?: string;
  provenance: Provenance;
}
export interface Payment { id: string; amount: Money; dueDate: ISODate; paidAt: ISODateTime; method?: "autopay" | "manual" }
export type LineCategory = "rent" | "fee" | "utility" | "concession" | "tax" | "other";
export interface InvoiceLine {
  id: string; description: string; amount: Money; category: LineCategory;
  utilityKind?: "water" | "electric" | "gas" | "trash" | "internet" | "other";
}
export interface Invoice {
  id: string; period: Period; postedAt: ISODateTime; dueDate: ISODate; total: Money; lines: InvoiceLine[]; source?: SourceRef;
}
export interface HousingSnapshot {
  source: DataSource;
  fetchedAt: ISODateTime;
  lease: LeaseTerms;
  autopayEnabled?: boolean;
  payments: Payment[];
  invoices: Invoice[]; // oldest first; >= 3 prior months enables utility baselines
}

// ---------- Findings and audit ----------
export type FindingKind =
  | "rent_mismatch" | "duplicate_charge" | "late_fee_on_time"
  | "unexplained_fee" | "missing_concession" | "utility_anomaly";
export type Confidence = "high" | "medium" | "low";
export interface EvidenceItem {
  label: string; invoiceId?: string; lineId?: string; paymentId?: string; leaseRef?: SourceRef;
  expected?: Money; actual?: Money; note: string;
}
export interface Finding {
  id: string; kind: FindingKind; period: Period;
  recoverable: Money; // POTENTIAL amount, never "confirmed"
  confidence: Confidence;
  rule: string; // deterministic rule id, e.g. "rent_mismatch.v1"
  title: string; // short deterministic title
  evidence: EvidenceItem[];
  status: "open" | "dismissed" | "inquiry_drafted";
}
/** E = R + F + U - C ; D = A - E. concessions are stored positive and subtracted. */
export interface MonthlyReconciliation {
  period: Period; rent: Money; fees: Money; utilities: Money; concessions: Money;
  expected: Money; actual: Money; discrepancy: Money; // discrepancy may be negative
}
export interface AuditResult {
  status: "issues" | "clean";
  source: DataSource; generatedAt: ISODateTime;
  findings: Finding[]; months: MonthlyReconciliation[];
  totalPotential: Money; confirmedSavings: Money;
  checked: { rule: string; label: string; passed: boolean }[]; // powers "clean bill of health"
}
export interface DashboardSummary {
  totalHousingSpendYtd: Money; currentMonth: MonthlyReconciliation; monthlyRent: Money;
  potentialOvercharges: Money; confirmedSavings: Money; activeInquiries: number;
  nextPaymentDue?: ISODate;
  trend: { period: Period; actual: Money; expected: Money }[];
  rentScore: number; // 0-100, deterministic (retention hook)
  streakMonths: number; // consecutive months audited (retention hook)
}

// ---------- Inquiries (renter -> property manager) ----------
export interface InquiryDraft {
  id: string; findingIds: string[]; to: string; subject: string; body: string;
  explanation: string; groundedOk: boolean; generatedBy: "claude" | "template";
}
export type InquiryStatus =
  | "drafted" | "approved" | "sent" | "awaiting_response" | "under_review" | "resolved" | "closed" | "failed";
export interface InquiryEvent {
  at: ISODateTime; type: "drafted" | "approved" | "sent" | "reply" | "followup" | "status_change" | "note"; summary: string;
}
export interface InquiryThread {
  id: string; findingIds: string[]; status: InquiryStatus; to: string; subject: string;
  events: InquiryEvent[];
  recovered?: Money; // renter-confirmed only
  gmailThreadId?: string; approvalHash?: string;
}
export interface ApproveInquiryRequest { to: string; subject: string; body: string }

// ---------- Market intelligence (kept separate from billing findings) ----------
export interface Listing {
  id: string; title: string; url?: string; neighborhood: string; beds: number; baths?: number;
  sqft?: number; askingRent: Money; amenities?: string[]; propertyType?: string; listedAt?: ISODate;
}
export interface MarketReport {
  source: "string" | "fixture"; fetchedAt: ISODateTime;
  query: { neighborhood: string; beds: number; sqft?: number };
  comps: Listing[]; currentRent: Money; medianAsking: Money; proposedRenewalRent?: Money;
  premiumVsMedianPct?: number; annualizedDifference?: Money;
  caveat: string; // "Above-market rent is not a billing error."
}

// ---------- Lease renewal ----------
export interface RenewalRow { term: string; current: Money; proposed: Money; delta: Money }
export interface RenewalComparison {
  rows: RenewalRow[]; currentMonthlyTotal: Money; proposedMonthlyTotal: Money; annualImpact: Money;
  changedClauses: { section?: string; summary: string }[];
}

// ---------- Documents, email, billing ----------
export type DocKind = "lease" | "invoice" | "renewal";
export interface ExtractedDocument {
  kind: DocKind; fileName: string; lease?: LeaseTerms; invoice?: Invoice; confidence: Confidence; warnings: string[];
}
export interface OutboundEmail { to: string; subject: string; body: string; threadId?: string }
export interface InboundMessage { id: string; threadId: string; from: string; at: ISODateTime; snippet: string }

export type Tier = "free" | "premium";
export interface Entitlement {
  tier: Tier; status: "active" | "canceled" | "past_due" | "none"; source: "whop" | "demo";
  whopMembershipId?: string; renewsAt?: ISODateTime;
}
export interface CheckoutResponse { purchaseUrl: string; planId: string; environment: "sandbox" | "production" }
export interface ApiError { error: string; code: string }
