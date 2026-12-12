// lib/api.ts. Typed fetch client for the UI (Lane 1 owns). One function per route; forwards ?fixture=.
import type {
  ApproveInquiryRequest,
  AuditResult,
  CheckoutResponse,
  DashboardSummary,
  DocKind,
  Entitlement,
  ExtractedDocument,
  InquiryDraft,
  InquiryStatus,
  InquiryThread,
  MarketReport,
  Money,
  RenewalComparison,
} from "./contracts";

export type Fixture = "issues" | "clean" | undefined;

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

function withFixture(path: string, fixture: Fixture): string {
  if (!fixture) return path;
  return `${path}${path.includes("?") ? "&" : "?"}fixture=${fixture}`;
}

async function request<T>(path: string, fixture: Fixture, init?: RequestInit): Promise<T> {
  const res = await fetch(withFixture(path, fixture), { cache: "no-store", ...init });
  const body: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = body as { error?: string; code?: string };
    throw new ApiClientError(res.status, err.code ?? "http_error", err.error ?? `HTTP ${res.status}`);
  }
  return body as T;
}
const jsonInit = (method: string, data: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(data),
});

export const api = {
  audit: (f?: Fixture) => request<AuditResult>("/api/audit", f),
  dashboard: (f?: Fixture) => request<DashboardSummary>("/api/dashboard", f),
  explainFinding: (id: string, f?: Fixture) =>
    request<{ explanation: string }>(`/api/findings/${encodeURIComponent(id)}/explain`, f),
  draftInquiry: (findingIds: string[], f?: Fixture) =>
    request<InquiryDraft>("/api/inquiries/draft", f, jsonInit("POST", { findingIds })),
  inquiries: (f?: Fixture) => request<InquiryThread[]>("/api/inquiries", f),
  inquiry: (id: string, f?: Fixture) => request<InquiryThread>(`/api/inquiries/${encodeURIComponent(id)}`, f),
  approveInquiry: (id: string, req: ApproveInquiryRequest, f?: Fixture) =>
    request<InquiryThread>(`/api/inquiries/${encodeURIComponent(id)}/approve`, f, jsonInit("POST", req)),
  updateInquiryStatus: (id: string, update: { status: InquiryStatus; note?: string; recovered?: Money }, f?: Fixture) =>
    request<InquiryThread>(`/api/inquiries/${encodeURIComponent(id)}/status`, f, jsonInit("PATCH", update)),
  market: (f?: Fixture) => request<MarketReport>("/api/market", f),
  renewal: (f?: Fixture) => request<RenewalComparison>("/api/renewal", f),
  extractDocument: (file: File, kind: DocKind, f?: Fixture) => {
    const form = new FormData();
    form.set("kind", kind);
    form.set("file", file);
    return request<ExtractedDocument>("/api/documents/extract", f, { method: "POST", body: form });
  },
  entitlement: (f?: Fixture) => request<Entitlement>("/api/entitlement", f),
  checkout: (f?: Fixture) => request<CheckoutResponse>("/api/billing/checkout", f, { method: "POST" }),
};

export function formatMoney(m: Money): string {
  return (m.cents / 100).toLocaleString("en-US", { style: "currency", currency: m.currency });
}
