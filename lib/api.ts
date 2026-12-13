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

/** An extraction job as the server reports it (see /api/documents/[id]). */
type ExtractionJob = {
  id: string;
  status: "processing" | "done" | "failed";
  document?: ExtractedDocument;
  error?: string;
};
const EXTRACT_POLL_MS = 1200;
const EXTRACT_POLL_MAX_MS = 90_000;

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
  extractDocument: async (file: File, kind: DocKind, f?: Fixture): Promise<ExtractedDocument> => {
    const form = new FormData();
    form.set("kind", kind);
    form.set("file", file);
    // The server answers with a job (202) that is read back from /api/documents/<id>. A server that returns the
    // document itself (an older platform) is accepted too.
    const first = await request<ExtractedDocument | ExtractionJob>("/api/documents/extract", f, {
      method: "POST",
      body: form,
    });
    if (!("status" in first)) return first;
    let job: ExtractionJob = first;
    const deadline = Date.now() + EXTRACT_POLL_MAX_MS;
    for (;;) {
      if (job.status === "failed") {
        const reason = job.error?.replace(/^[a-z_]+:\s*/, "").trim();
        throw new ApiClientError(422, "extraction_failed", reason || "We couldn't read that file.");
      }
      if (job.status === "done" && job.document) return job.document;
      if (Date.now() > deadline) {
        throw new ApiClientError(504, "extraction_timeout", "Reading is taking longer than expected. Try again.");
      }
      if (job.status === "processing") await new Promise((r) => setTimeout(r, EXTRACT_POLL_MS));
      job = await request<ExtractionJob>(`/api/documents/${encodeURIComponent(job.id)}`, f);
    }
  },
  entitlement: (f?: Fixture) => request<Entitlement>("/api/entitlement", f),
  checkout: (f?: Fixture) => request<CheckoutResponse>("/api/billing/checkout", f, { method: "POST" }),
};

export function formatMoney(m: Money): string {
  return (m.cents / 100).toLocaleString("en-US", { style: "currency", currency: m.currency });
}
