// pnpm smoke. Hits every route in issues + clean modes, validates responses with zod, checks error paths, prints a checklist.
// SMOKE_BASE_URL defaults to http://localhost:3000.
import type { z } from "zod";
import {
  ApiErrorSchema,
  AuditResultSchema,
  CheckoutResponseSchema,
  DashboardSummarySchema,
  EntitlementSchema,
  ExplainResponseSchema,
  ExtractedDocumentSchema,
  IngestResponseSchema,
  InquiryDraftSchema,
  InquiryThreadListSchema,
  InquiryThreadSchema,
  MarketReportSchema,
  RenewalComparisonSchema,
  WebhookResponseSchema,
} from "../lib/schemas";

const BASE = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";
const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

type Check = {
  name: string;
  path: string;
  init?: RequestInit | (() => RequestInit);
  schema: z.ZodType;
  modes?: ("issues" | "clean")[];
};

const extractForm = (): RequestInit => {
  const form = new FormData();
  form.set("kind", "invoice");
  form.set("file", new File([new Uint8Array([37, 80, 68, 70])], "smoke.pdf", { type: "application/pdf" }));
  return { method: "POST", body: form };
};

const checks: Check[] = [
  { name: "audit", path: "/api/audit", schema: AuditResultSchema },
  { name: "dashboard", path: "/api/dashboard", schema: DashboardSummarySchema },
  {
    name: "explain",
    path: "/api/findings/f-2026-12-rent-mismatch/explain",
    schema: ExplainResponseSchema,
    modes: ["issues"],
  },
  {
    name: "draft",
    path: "/api/inquiries/draft",
    init: json({ findingIds: ["f-2026-12-rent-mismatch"] }),
    schema: InquiryDraftSchema,
    modes: ["issues"],
  },
  { name: "inquiries", path: "/api/inquiries", schema: InquiryThreadListSchema },
  { name: "inquiry", path: "/api/inquiries/inq-2026-12-rent", schema: InquiryThreadSchema },
  {
    name: "approve",
    path: "/api/inquiries/inq-2026-12-rent/approve",
    init: json({ to: "manager@demo-property.example", subject: "Smoke", body: "Smoke test body" }),
    schema: InquiryThreadSchema,
  },
  {
    name: "status",
    path: "/api/inquiries/inq-2026-12-rent/status",
    init: { ...json({ status: "under_review" }), method: "PATCH" },
    schema: InquiryThreadSchema,
  },
  { name: "market", path: "/api/market", schema: MarketReportSchema },
  { name: "renewal", path: "/api/renewal", schema: RenewalComparisonSchema },
  { name: "extract", path: "/api/documents/extract", init: extractForm, schema: ExtractedDocumentSchema },
  { name: "ingest", path: "/api/snapshot/ingest", init: json({}), schema: IngestResponseSchema },
  { name: "entitlement", path: "/api/entitlement", schema: EntitlementSchema },
  { name: "checkout", path: "/api/billing/checkout", init: { method: "POST" }, schema: CheckoutResponseSchema },
  { name: "webhook", path: "/api/whop/webhook", init: json({}), schema: WebhookResponseSchema },
];

// Error paths: each must return this status with an ApiError body carrying this code.
const errorChecks: { name: string; path: string; init?: RequestInit; status: number; code: string }[] = [
  {
    name: "draft rejects malformed JSON",
    path: "/api/inquiries/draft",
    init: { ...json({}), body: "{oops" },
    status: 400,
    code: "invalid_json",
  },
  {
    name: "draft rejects empty findingIds",
    path: "/api/inquiries/draft",
    init: json({ findingIds: [] }),
    status: 400,
    code: "invalid_request",
  },
  {
    name: "approve rejects missing fields",
    path: "/api/inquiries/inq-2026-12-rent/approve",
    init: json({ to: "manager@demo-property.example" }),
    status: 400,
    code: "invalid_request",
  },
  {
    name: "extract rejects non-multipart",
    path: "/api/documents/extract",
    init: json({}),
    status: 400,
    code: "invalid_form",
  },
  { name: "unknown finding is 404", path: "/api/findings/nope/explain", status: 404, code: "finding_not_found" },
  { name: "unknown inquiry is 404", path: "/api/inquiries/nope", status: 404, code: "inquiry_not_found" },
];

async function main() {
  let failures = 0;
  for (const mode of ["issues", "clean"] as const) {
    console.log(`\n== fixture=${mode} ==`);
    for (const c of checks) {
      if (c.modes && !c.modes.includes(mode)) continue;
      const init = typeof c.init === "function" ? c.init() : c.init;
      try {
        const res = await fetch(`${BASE}${c.path}?fixture=${mode}`, init);
        const body: unknown = await res.json();
        if (!res.ok) throw new Error(`HTTP ${res.status} ${JSON.stringify(body)}`);
        const parsed = c.schema.safeParse(body);
        if (!parsed.success)
          throw new Error(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
        if (c.name === "audit") {
          const audit = parsed.data as z.infer<typeof AuditResultSchema>;
          const want = mode === "clean" ? "clean" : "issues";
          if (audit.status !== want) throw new Error(`expected status ${want}, got ${audit.status}`);
        }
        console.log(`  [x] ${c.name}`);
      } catch (err) {
        failures++;
        console.log(`  [ ] ${c.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  console.log("\n== error paths ==");
  for (const c of errorChecks) {
    try {
      const res = await fetch(`${BASE}${c.path}?fixture=issues`, c.init);
      const body: unknown = await res.json();
      const parsed = ApiErrorSchema.safeParse(body);
      if (res.status !== c.status || !parsed.success || parsed.data.code !== c.code)
        throw new Error(`expected ${c.status} ${c.code}, got ${res.status} ${JSON.stringify(body)}`);
      console.log(`  [x] ${c.name}`);
    } catch (err) {
      failures++;
      console.log(`  [ ] ${c.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke checks passed");
  process.exit(failures ? 1 : 0);
}

void main();
