import type {
  AuditResult, CheckoutResponse, DocKind, ExtractedDocument, Finding, HousingSnapshot, InboundMessage,
  InquiryDraft, LeaseTerms, MarketReport, Money, OutboundEmail, RenewalComparison,
} from "./contracts";

// Each seam has ONE owner. Until the owner ships, routes return fixtures typed with contracts.ts.
export type GetSnapshot = (userId: string) => Promise<HousingSnapshot>; // Lane 2 (reads store; fed by bilt:sync, uploads, fixtures)
export type RunAudit = (snapshot: HousingSnapshot) => AuditResult; // Lane 3. PURE and deterministic
export type ExplainFinding = (finding: Finding, snapshot: HousingSnapshot) => Promise<string>; // Lane 3
export type DraftInquiry = (findings: Finding[], snapshot: HousingSnapshot) => Promise<InquiryDraft>; // Lane 3
export type ExtractDocument = (input: { fileName: string; mimeType: string; bytes: Uint8Array; kind: DocKind }) => Promise<ExtractedDocument>; // Lane 3
export type CompareRenewal = (current: LeaseTerms, proposed: LeaseTerms) => RenewalComparison; // Lane 3. PURE
export type GetMarketReport = (snapshot: HousingSnapshot, proposedRenewalRent?: Money) => Promise<MarketReport>; // Lane 1 (String)
export interface Mailer { // Lane 2. impls: GmailMailer, MailtoMailer (no-send fallback)
  send(m: OutboundEmail): Promise<{ messageId: string; threadId: string }>;
  readThread(threadId: string): Promise<InboundMessage[]>;
}
export type CreateCheckout = (userId: string) => Promise<CheckoutResponse>; // Lane 2 (Whop checkout configuration)
