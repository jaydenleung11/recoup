// pnpm smoke. Hits every route in issues + clean modes, validates responses with zod, checks error paths,
// runs the approval + ingest flows, and prints a checklist. SMOKE_BASE_URL defaults to http://localhost:3000.
// Loads .env.local (if present) for INGEST_SECRET only; never prints env values.
// Safety: when the server's mailer is Gmail, the approve-and-send flow is skipped unless SMOKE_ALLOW_SEND=true
// (it would email DEMO_RECIPIENT). Billing routes (Terminal B) are checked tolerantly until billing merges.
import { existsSync } from "node:fs";
import type { z } from "zod";
import { signIngest } from "../lib/platform/ingest";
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
} from "../lib/schemas";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const BASE = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";
const IS_LOCAL = /localhost|127\.0\.0\.1/.test(BASE);
const json = (body: unknown, method = "POST"): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

type Check = {
  name: string;
  path: string;
  init?: RequestInit | (() => RequestInit);
  schema: z.ZodType;
  modes?: ("issues" | "clean")[];
  /** Also accept these ApiError statuses (routes still being built in another worktree). */
  tolerate?: number[];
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
  { name: "inquiry", path: "/api/inquiries/inq-2026-12-rent", schema: InquiryThreadSchema, modes: ["issues"] },
  {
    name: "status",
    path: "/api/inquiries/inq-2026-12-rent/status",
    init: json({ status: "under_review" }, "PATCH"),
    schema: InquiryThreadSchema,
    modes: ["issues"],
  },
  { name: "market", path: "/api/market", schema: MarketReportSchema, tolerate: [402] },
  { name: "renewal", path: "/api/renewal", schema: RenewalComparisonSchema, tolerate: [402] },
  {
    name: "extract",
    path: "/api/documents/extract",
    init: extractForm,
    schema: ExtractedDocumentSchema,
    tolerate: [202],
  },
  { name: "entitlement", path: "/api/entitlement", schema: EntitlementSchema },
  {
    name: "checkout",
    path: "/api/billing/checkout",
    init: { method: "POST" },
    schema: CheckoutResponseSchema,
    tolerate: [501],
  },
];

// Error paths: each must return this status with an ApiError body carrying this code.
const errorChecks: { name: string; path: string; init?: RequestInit; status: number; code: string | string[] }[] = [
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
    name: "approve without a draft is 404",
    path: "/api/inquiries/smoke-no-such-draft/approve",
    init: json({ to: "x@example.invalid", subject: "s", body: "b" }),
    status: 404,
    code: "draft_not_found",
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
  {
    name: "unsigned ingest is 401",
    path: "/api/snapshot/ingest",
    init: json({}),
    status: 401,
    code: ["signature_missing", "ingest_not_configured"],
  },
  {
    name: "forged ingest is 401",
    path: "/api/snapshot/ingest",
    init: {
      ...json({}),
      headers: {
        "content-type": "application/json",
        "x-recoup-timestamp": String(Math.floor(Date.now() / 1000)),
        "x-recoup-signature": "v1=" + "0".repeat(64),
      },
    },
    status: 401,
    code: ["invalid_signature", "ingest_not_configured"],
  },
  {
    name: "unsigned webhook is 401",
    path: "/api/whop/webhook",
    init: json({}),
    status: 401,
    code: ["invalid_signature", "webhook_not_configured"],
  },
];

let failures = 0;
const pass = (name: string) => console.log(`  [x] ${name}`);
const fail = (name: string, why: string) => {
  failures++;
  console.log(`  [ ] ${name}: ${why}`);
};
const skip = (name: string, why: string) => console.log(`  [-] ${name}: skipped (${why})`);

async function call(path: string, init?: RequestInit, mode = "issues") {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${BASE}${path}${sep}fixture=${mode}`, init);
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* non-JSON body; reported below */
  }
  return { status: res.status, body };
}

async function expectError(
  name: string,
  path: string,
  init: RequestInit | undefined,
  status: number,
  code: string | string[],
) {
  const codes = Array.isArray(code) ? code : [code];
  try {
    const r = await call(path, init);
    const parsed = ApiErrorSchema.safeParse(r.body);
    if (
      !parsed.success ||
      !codes.includes(parsed.data.code) ||
      (r.status !== status && !(parsed.data.code.endsWith("_not_configured") && r.status >= 500))
    )
      throw new Error(`expected ${status} ${codes.join("|")}, got ${r.status} ${JSON.stringify(r.body)}`);
    pass(parsed.data.code.endsWith("_not_configured") ? `${name} (server not configured: ${parsed.data.code})` : name);
  } catch (err) {
    fail(name, err instanceof Error ? err.message : String(err));
  }
}

async function routeChecks() {
  for (const mode of ["issues", "clean"] as const) {
    console.log(`\n== fixture=${mode} ==`);
    for (const c of checks) {
      if (c.modes && !c.modes.includes(mode)) continue;
      const init = typeof c.init === "function" ? c.init() : c.init;
      try {
        const r = await call(c.path, init, mode);
        if (c.tolerate?.includes(r.status)) {
          pass(`${c.name} (tolerated ${r.status})`);
          continue;
        }
        if (r.status < 200 || r.status > 299) throw new Error(`HTTP ${r.status} ${JSON.stringify(r.body)}`);
        const parsed = c.schema.safeParse(r.body);
        if (!parsed.success)
          throw new Error(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
        if (c.name === "audit") {
          const audit = parsed.data as z.infer<typeof AuditResultSchema>;
          const want = mode === "clean" ? "clean" : "issues";
          if (audit.status !== want) throw new Error(`expected status ${want}, got ${audit.status}`);
        }
        pass(c.name);
      } catch (err) {
        fail(c.name, err instanceof Error ? err.message : String(err));
      }
    }
  }
}

type Health = { store?: string; mailer?: string; dataSource?: string };

async function health(): Promise<Health> {
  console.log("\n== health ==");
  try {
    const r = await call("/api/health");
    if (r.status !== 200 || typeof r.body !== "object" || r.body === null) throw new Error(`HTTP ${r.status}`);
    const h = r.body as Health;
    console.log(`  store=${h.store} mailer=${h.mailer} dataSource=${h.dataSource}`);
    if (!IS_LOCAL && h.store !== "blobs") fail("deployed store is Netlify Blobs", `store=${h.store}`);
    else pass(IS_LOCAL ? "health" : "deployed store is Netlify Blobs");
    return h;
  } catch (err) {
    fail("health", err instanceof Error ? err.message : String(err));
    return {};
  }
}

async function approvalFlow(h: Health) {
  console.log("\n== approval flow ==");
  const d = await call("/api/inquiries/draft", json({ findingIds: ["f-2026-12-rent-mismatch"] }));
  const draft = InquiryDraftSchema.safeParse(d.body);
  if (d.status !== 200 || !draft.success)
    return fail("draft for approval flow", `HTTP ${d.status} ${JSON.stringify(d.body)}`);
  const { id, to, subject, body } = draft.data;
  const approvePath = `/api/inquiries/${encodeURIComponent(id)}/approve`;

  if (process.env.ALLOW_REAL_RECIPIENTS !== "true")
    await expectError(
      "disallowed recipient refused",
      approvePath,
      json({ to: "not-the-demo@example.invalid", subject, body }),
      400,
      "recipient_not_allowed",
    );
  await expectError(
    "multi-recipient refused",
    approvePath,
    json({ to: `${to},x@example.invalid`, subject, body }),
    400,
    "recipient_not_allowed",
  );

  if (h.mailer === "gmail" && process.env.SMOKE_ALLOW_SEND !== "true")
    return skip(
      "approve / idempotent / 409",
      "server mailer is gmail; set SMOKE_ALLOW_SEND=true to email DEMO_RECIPIENT",
    );

  const a1 = await call(approvePath, json({ to, subject, body }));
  const t1 = InquiryThreadSchema.safeParse(a1.body);
  if (a1.status === 400 && (a1.body as { code?: string })?.code === "recipient_not_allowed")
    return skip("approve / idempotent / 409", "DEMO_RECIPIENT is not set on the server");
  if (a1.status !== 200 || !t1.success) return fail("approve", `HTTP ${a1.status} ${JSON.stringify(a1.body)}`);
  if (!["approved", "sent"].includes(t1.data.status)) return fail("approve", `status ${t1.data.status}`);
  pass(`approve (status ${t1.data.status}, mailer ${h.mailer ?? "?"})`);

  const a2 = await call(approvePath, json({ to, subject, body }));
  const t2 = InquiryThreadSchema.safeParse(a2.body);
  if (
    a2.status === 200 &&
    t2.success &&
    t2.data.events.length === t1.data.events.length &&
    t2.data.status === t1.data.status
  )
    pass("approve is idempotent");
  else fail("approve is idempotent", `HTTP ${a2.status} ${JSON.stringify(a2.body)}`);

  const g = await call(`/api/inquiries/${encodeURIComponent(id)}`, undefined, "clean");
  if (g.status === 200 && InquiryThreadSchema.safeParse(g.body).success) pass("thread persisted across requests");
  else fail("thread persisted across requests", `HTTP ${g.status}`);

  if (t1.data.status === "approved") {
    const s = await call(
      `/api/inquiries/${encodeURIComponent(id)}/status`,
      json({ status: "sent", note: "Sent from my mail app." }, "PATCH"),
    );
    if (s.status !== 200) return fail("mark sent (mailto)", `HTTP ${s.status} ${JSON.stringify(s.body)}`);
  }
  await expectError(
    "hash mismatch after send is 409",
    approvePath,
    json({ to, subject, body: body + "\n(edited)" }),
    409,
    "already_sent",
  );
}

async function ingestFlow() {
  console.log("\n== signed ingest ==");
  const secret = process.env.INGEST_SECRET;
  if (!secret || secret === "changeme") return skip("signed ingest stored", "INGEST_SECRET not set locally");
  const { loadFixture } = await import("../lib/fixtures");
  const raw = JSON.stringify(loadFixture("clean.snapshot"));
  const now = Math.floor(Date.now() / 1000);
  const headers = (ts: number) => ({
    "content-type": "application/json",
    "x-recoup-timestamp": String(ts),
    "x-recoup-signature": signIngest(raw, secret, ts),
    "x-recoup-user": "smoke",
  });
  const ok = await call("/api/snapshot/ingest", { method: "POST", headers: headers(now), body: raw });
  const parsed = IngestResponseSchema.safeParse(ok.body);
  if (ok.status === 200 && parsed.success && parsed.data.stored) pass("signed ingest stored");
  else fail("signed ingest stored", `HTTP ${ok.status} ${JSON.stringify(ok.body)}`);
  await expectError(
    "stale ingest is 401",
    "/api/snapshot/ingest",
    { method: "POST", headers: headers(now - 600), body: raw },
    401,
    "stale_timestamp",
  );
}

async function main() {
  console.log(`smoke against ${BASE}`);
  await routeChecks();
  const h = await health();
  console.log("\n== error paths ==");
  for (const c of errorChecks) await expectError(c.name, c.path, c.init, c.status, c.code);
  await approvalFlow(h);
  await ingestFlow();
  console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke checks passed");
  process.exit(failures ? 1 : 0);
}

void main();
