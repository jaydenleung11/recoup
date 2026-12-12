// lib/schemas.ts. Zod mirror of lib/contracts.ts (Lane 2 owns).
// Every schema must stay assignable BOTH ways to its contract type; see the compile-time checks at the bottom.
import { z } from "zod";
import type * as C from "./contracts";

export const MoneySchema = z.object({ cents: z.number().int(), currency: z.literal("USD") });
export const ISODateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");
export const ISODateTimeSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/, "expected ISO datetime");
export const PeriodSchema = z.string().regex(/^\d{4}-\d{2}$/, "expected YYYY-MM");

export const DataSourceSchema = z.enum(["fixture", "live", "upload"]);
export const ProvenanceSchema = z.enum(["bilt_mcp", "uploaded_lease", "uploaded_invoice", "fixture"]);

export const SourceRefSchema = z.object({
  provenance: ProvenanceSchema,
  doc: z.string().optional(),
  section: z.string().optional(),
  page: z.number().int().optional(),
  excerpt: z.string().max(300).optional(),
});

// ---------- Housing data ----------
export const LeaseFeeSchema = z.object({
  id: z.string(),
  description: z.string(),
  amount: MoneySchema,
  source: SourceRefSchema.optional(),
});
export const LeaseConcessionSchema = z.object({
  id: z.string(),
  description: z.string(),
  amount: MoneySchema,
  startDate: ISODateSchema.optional(),
  endDate: ISODateSchema.optional(),
  source: SourceRefSchema.optional(),
});
export const LeaseTermsSchema = z.object({
  id: z.string(),
  startDate: ISODateSchema,
  endDate: ISODateSchema,
  monthlyRent: MoneySchema,
  rentSource: SourceRefSchema.optional(),
  fees: z.array(LeaseFeeSchema),
  concessions: z.array(LeaseConcessionSchema),
  lateFee: z
    .object({
      amount: MoneySchema,
      dueDay: z.number().int(),
      graceDays: z.number().int(),
      source: SourceRefSchema.optional(),
    })
    .optional(),
  managerEmail: z.string().optional(),
  provenance: ProvenanceSchema,
});
export const PaymentSchema = z.object({
  id: z.string(),
  amount: MoneySchema,
  dueDate: ISODateSchema,
  paidAt: ISODateTimeSchema,
  method: z.enum(["autopay", "manual"]).optional(),
});
export const LineCategorySchema = z.enum(["rent", "fee", "utility", "concession", "tax", "other"]);
export const InvoiceLineSchema = z.object({
  id: z.string(),
  description: z.string(),
  amount: MoneySchema,
  category: LineCategorySchema,
  utilityKind: z.enum(["water", "electric", "gas", "trash", "internet", "other"]).optional(),
});
export const InvoiceSchema = z.object({
  id: z.string(),
  period: PeriodSchema,
  postedAt: ISODateTimeSchema,
  dueDate: ISODateSchema,
  total: MoneySchema,
  lines: z.array(InvoiceLineSchema),
  source: SourceRefSchema.optional(),
});
export const HousingSnapshotSchema = z.object({
  source: DataSourceSchema,
  fetchedAt: ISODateTimeSchema,
  lease: LeaseTermsSchema,
  autopayEnabled: z.boolean().optional(),
  payments: z.array(PaymentSchema),
  invoices: z.array(InvoiceSchema),
});

// ---------- Findings and audit ----------
export const FindingKindSchema = z.enum([
  "rent_mismatch",
  "duplicate_charge",
  "late_fee_on_time",
  "unexplained_fee",
  "missing_concession",
  "utility_anomaly",
]);
export const ConfidenceSchema = z.enum(["high", "medium", "low"]);
export const EvidenceItemSchema = z.object({
  label: z.string(),
  invoiceId: z.string().optional(),
  lineId: z.string().optional(),
  paymentId: z.string().optional(),
  leaseRef: SourceRefSchema.optional(),
  expected: MoneySchema.optional(),
  actual: MoneySchema.optional(),
  note: z.string(),
});
export const FindingSchema = z.object({
  id: z.string(),
  kind: FindingKindSchema,
  period: PeriodSchema,
  recoverable: MoneySchema,
  confidence: ConfidenceSchema,
  rule: z.string(),
  title: z.string(),
  evidence: z.array(EvidenceItemSchema),
  status: z.enum(["open", "dismissed", "inquiry_drafted"]),
});
export const MonthlyReconciliationSchema = z.object({
  period: PeriodSchema,
  rent: MoneySchema,
  fees: MoneySchema,
  utilities: MoneySchema,
  concessions: MoneySchema,
  expected: MoneySchema,
  actual: MoneySchema,
  discrepancy: MoneySchema,
});
export const AuditResultSchema = z.object({
  status: z.enum(["issues", "clean"]),
  source: DataSourceSchema,
  generatedAt: ISODateTimeSchema,
  findings: z.array(FindingSchema),
  months: z.array(MonthlyReconciliationSchema),
  totalPotential: MoneySchema,
  confirmedSavings: MoneySchema,
  checked: z.array(z.object({ rule: z.string(), label: z.string(), passed: z.boolean() })),
});
export const DashboardSummarySchema = z.object({
  totalHousingSpendYtd: MoneySchema,
  currentMonth: MonthlyReconciliationSchema,
  monthlyRent: MoneySchema,
  potentialOvercharges: MoneySchema,
  confirmedSavings: MoneySchema,
  activeInquiries: z.number().int(),
  nextPaymentDue: ISODateSchema.optional(),
  trend: z.array(z.object({ period: PeriodSchema, actual: MoneySchema, expected: MoneySchema })),
  rentScore: z.number().min(0).max(100),
  streakMonths: z.number().int(),
});

// ---------- Inquiries ----------
export const InquiryDraftSchema = z.object({
  id: z.string(),
  findingIds: z.array(z.string()),
  to: z.string(),
  subject: z.string(),
  body: z.string(),
  explanation: z.string(),
  groundedOk: z.boolean(),
  generatedBy: z.enum(["claude", "template"]),
});
export const InquiryStatusSchema = z.enum([
  "drafted",
  "approved",
  "sent",
  "awaiting_response",
  "under_review",
  "resolved",
  "closed",
  "failed",
]);
export const InquiryEventSchema = z.object({
  at: ISODateTimeSchema,
  type: z.enum(["drafted", "approved", "sent", "reply", "followup", "status_change", "note"]),
  summary: z.string(),
});
export const InquiryThreadSchema = z.object({
  id: z.string(),
  findingIds: z.array(z.string()),
  status: InquiryStatusSchema,
  to: z.string(),
  subject: z.string(),
  events: z.array(InquiryEventSchema),
  recovered: MoneySchema.optional(),
  gmailThreadId: z.string().optional(),
  approvalHash: z.string().optional(),
});
export const ApproveInquiryRequestSchema = z.object({
  to: z.string().min(1),
  subject: z.string().min(1),
  body: z.string().min(1),
});

// ---------- Market ----------
export const ListingSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string().optional(),
  neighborhood: z.string(),
  beds: z.number(),
  baths: z.number().optional(),
  sqft: z.number().optional(),
  askingRent: MoneySchema,
  amenities: z.array(z.string()).optional(),
  propertyType: z.string().optional(),
  listedAt: ISODateSchema.optional(),
});
export const MarketReportSchema = z.object({
  source: z.enum(["string", "fixture"]),
  fetchedAt: ISODateTimeSchema,
  query: z.object({ neighborhood: z.string(), beds: z.number(), sqft: z.number().optional() }),
  comps: z.array(ListingSchema),
  currentRent: MoneySchema,
  medianAsking: MoneySchema,
  proposedRenewalRent: MoneySchema.optional(),
  premiumVsMedianPct: z.number().optional(),
  annualizedDifference: MoneySchema.optional(),
  caveat: z.string(),
});

// ---------- Renewal ----------
export const RenewalRowSchema = z.object({
  term: z.string(),
  current: MoneySchema,
  proposed: MoneySchema,
  delta: MoneySchema,
});
export const RenewalComparisonSchema = z.object({
  rows: z.array(RenewalRowSchema),
  currentMonthlyTotal: MoneySchema,
  proposedMonthlyTotal: MoneySchema,
  annualImpact: MoneySchema,
  changedClauses: z.array(z.object({ section: z.string().optional(), summary: z.string() })),
});

// ---------- Documents, email, billing ----------
export const DocKindSchema = z.enum(["lease", "invoice", "renewal"]);
export const ExtractedDocumentSchema = z.object({
  kind: DocKindSchema,
  fileName: z.string(),
  lease: LeaseTermsSchema.optional(),
  invoice: InvoiceSchema.optional(),
  confidence: ConfidenceSchema,
  warnings: z.array(z.string()),
});
export const ExtractionJobSchema = z.object({
  id: z.string(),
  status: z.enum(["processing", "done", "failed"]),
  document: ExtractedDocumentSchema.optional(),
  error: z.string().optional(),
});
export const OutboundEmailSchema = z.object({
  to: z.string(),
  subject: z.string(),
  body: z.string(),
  threadId: z.string().optional(),
});
export const InboundMessageSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  from: z.string(),
  at: ISODateTimeSchema,
  snippet: z.string(),
});
export const TierSchema = z.enum(["free", "premium"]);
export const EntitlementSchema = z.object({
  tier: TierSchema,
  status: z.enum(["active", "canceled", "past_due", "none"]),
  source: z.enum(["whop", "demo"]),
  whopMembershipId: z.string().optional(),
  renewsAt: ISODateTimeSchema.optional(),
});
export const CheckoutResponseSchema = z.object({
  purchaseUrl: z.string(),
  planId: z.string(),
  environment: z.enum(["sandbox", "production"]),
});
export const ApiErrorSchema = z.object({ error: z.string(), code: z.string() });

// ---------- Route-local shapes (not in contracts.ts) ----------
export const ExplainResponseSchema = z.object({ explanation: z.string() });
export const DraftRequestSchema = z.object({ findingIds: z.array(z.string()).min(1) });
export const StatusUpdateRequestSchema = z.object({
  status: InquiryStatusSchema,
  note: z.string().optional(),
  recovered: MoneySchema.optional(),
});
export const IngestResponseSchema = z.object({ ok: z.boolean(), stored: z.boolean() });
export const WebhookResponseSchema = z.object({ received: z.boolean() });
export const InquiryThreadListSchema = z.array(InquiryThreadSchema);

// ---------- Compile-time two-way assignability checks ----------
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Check<S extends z.ZodType, T> = Same<z.infer<S>, T>;
// If any line below errors, schemas.ts and contracts.ts have drifted.
export const _schemaContractChecks: {
  money: Check<typeof MoneySchema, C.Money>;
  sourceRef: Check<typeof SourceRefSchema, C.SourceRef>;
  leaseFee: Check<typeof LeaseFeeSchema, C.LeaseFee>;
  leaseConcession: Check<typeof LeaseConcessionSchema, C.LeaseConcession>;
  leaseTerms: Check<typeof LeaseTermsSchema, C.LeaseTerms>;
  payment: Check<typeof PaymentSchema, C.Payment>;
  invoiceLine: Check<typeof InvoiceLineSchema, C.InvoiceLine>;
  invoice: Check<typeof InvoiceSchema, C.Invoice>;
  snapshot: Check<typeof HousingSnapshotSchema, C.HousingSnapshot>;
  evidence: Check<typeof EvidenceItemSchema, C.EvidenceItem>;
  finding: Check<typeof FindingSchema, C.Finding>;
  month: Check<typeof MonthlyReconciliationSchema, C.MonthlyReconciliation>;
  audit: Check<typeof AuditResultSchema, C.AuditResult>;
  dashboard: Check<typeof DashboardSummarySchema, C.DashboardSummary>;
  draft: Check<typeof InquiryDraftSchema, C.InquiryDraft>;
  event: Check<typeof InquiryEventSchema, C.InquiryEvent>;
  thread: Check<typeof InquiryThreadSchema, C.InquiryThread>;
  approve: Check<typeof ApproveInquiryRequestSchema, C.ApproveInquiryRequest>;
  listing: Check<typeof ListingSchema, C.Listing>;
  market: Check<typeof MarketReportSchema, C.MarketReport>;
  renewalRow: Check<typeof RenewalRowSchema, C.RenewalRow>;
  renewal: Check<typeof RenewalComparisonSchema, C.RenewalComparison>;
  extracted: Check<typeof ExtractedDocumentSchema, C.ExtractedDocument>;
  outbound: Check<typeof OutboundEmailSchema, C.OutboundEmail>;
  inbound: Check<typeof InboundMessageSchema, C.InboundMessage>;
  entitlement: Check<typeof EntitlementSchema, C.Entitlement>;
  checkout: Check<typeof CheckoutResponseSchema, C.CheckoutResponse>;
  apiError: Check<typeof ApiErrorSchema, C.ApiError>;
} = {
  money: true,
  sourceRef: true,
  leaseFee: true,
  leaseConcession: true,
  leaseTerms: true,
  payment: true,
  invoiceLine: true,
  invoice: true,
  snapshot: true,
  evidence: true,
  finding: true,
  month: true,
  audit: true,
  dashboard: true,
  draft: true,
  event: true,
  thread: true,
  approve: true,
  listing: true,
  market: true,
  renewalRow: true,
  renewal: true,
  extracted: true,
  outbound: true,
  inbound: true,
  entitlement: true,
  checkout: true,
  apiError: true,
};
