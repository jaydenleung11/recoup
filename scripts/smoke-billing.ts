// pnpm exec tsx scripts/smoke-billing.ts. Terminal B (Whop billing) smoke: entitlement, webhook signature, gating, checkout.
// SMOKE_BASE_URL defaults to http://localhost:3001 (Terminal B's dev server).
// The server's env is not visible from here, so expectations are explicit:
//   SMOKE_GATING=enforce|bypass   what the server runs with (default: accept either and report which)
//   SMOKE_EXPECT_TIER=free|premium  expected entitlement tier (default free; set premium after the HB3 sandbox purchase)
//   SMOKE_BILLING=configured|unconfigured  checkout env on the server (default: accept 200-with-URL or 501, report which)
//   SMOKE_WEBHOOK=configured|unconfigured  WHOP_WEBHOOK_SECRET on the server (default: accept 401 or 501, report which)
// Never prints secrets; it holds none.
import { ApiErrorSchema, CheckoutResponseSchema, EntitlementSchema, MarketReportSchema, RenewalComparisonSchema } from "../lib/schemas";

const BASE = process.env.SMOKE_BASE_URL ?? "http://localhost:3001";
const GATING = process.env.SMOKE_GATING;
const EXPECT_TIER = process.env.SMOKE_EXPECT_TIER ?? "free";
const BILLING = process.env.SMOKE_BILLING;
const WEBHOOK = process.env.SMOKE_WEBHOOK;

type Result = { name: string; pass: boolean; detail: string };
const results: Result[] = [];
const record = (name: string, pass: boolean, detail: string): undefined => {
  results.push({ name, pass, detail });
};

async function call(path: string, init?: RequestInit): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${BASE}${path}`, { redirect: "manual", ...init });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* non-JSON body; keep text */
  }
  return { status: res.status, body };
}

const codeOf = (body: unknown) => {
  const parsed = ApiErrorSchema.safeParse(body);
  return parsed.success ? parsed.data.code : undefined;
};

async function entitlement() {
  const { status, body } = await call("/api/entitlement");
  const parsed = EntitlementSchema.safeParse(body);
  if (status !== 200 || !parsed.success) return record("entitlement", false, `status ${status}, schema ${parsed.success}`);
  const e = parsed.data;
  const pass =
    EXPECT_TIER === "premium"
      ? e.tier === "premium" && e.status === "active" && e.source === "whop"
      : e.tier === "free";
  record("entitlement", pass, `tier=${e.tier} status=${e.status} source=${e.source} (expected ${EXPECT_TIER})`);
  return e;
}

async function webhookUnsigned() {
  const body = JSON.stringify({ type: "membership.activated", data: { id: "mem_smoke" } });
  const unsigned = await call("/api/whop/webhook", { method: "POST", headers: { "content-type": "application/json" }, body });
  const forged = await call("/api/whop/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "webhook-id": `msg_smoke_${Date.now()}`,
      "webhook-timestamp": String(Math.floor(Date.now() / 1000)),
      "webhook-signature": "v1,c21va2Utbm90LWEtcmVhbC1zaWduYXR1cmU=",
    },
    body,
  });
  for (const [name, r] of [["webhook unsigned", unsigned], ["webhook forged signature", forged]] as const) {
    const code = codeOf(r.body);
    const rejected = r.status === 401 && code === "invalid_signature";
    const unconfigured = r.status === 501 && code === "webhook_not_configured";
    const pass = WEBHOOK === "configured" ? rejected : WEBHOOK === "unconfigured" ? unconfigured : rejected || unconfigured;
    record(name, pass, `status ${r.status} code ${code ?? "-"}${unconfigured ? " (secret not set on server)" : ""}`);
  }
}

async function gating(tier: string | undefined) {
  for (const [name, path, schema] of [
    ["gating market", "/api/market", MarketReportSchema],
    ["gating renewal", "/api/renewal", RenewalComparisonSchema],
  ] as const) {
    const r = await call(path);
    const blocked = r.status === 402 && codeOf(r.body) === "premium_required";
    const allowed = r.status === 200 && schema.safeParse(r.body).success;
    let pass: boolean;
    if (GATING === "enforce") pass = tier === "premium" ? allowed : blocked;
    else if (GATING === "bypass") pass = allowed;
    else pass = blocked || allowed;
    record(name, pass, `status ${r.status}${blocked ? " premium_required" : ""} (gating ${GATING ?? "unknown"}, tier ${tier ?? "?"})`);
  }
}

async function checkout() {
  const r = await call("/api/billing/checkout", { method: "POST" });
  const parsed = CheckoutResponseSchema.safeParse(r.body);
  const configured =
    r.status === 200 &&
    parsed.success &&
    parsed.data.environment === "sandbox" &&
    /^https:\/\//.test(parsed.data.purchaseUrl) &&
    !parsed.data.purchaseUrl.includes("PLACEHOLDER");
  const unconfigured = r.status === 501 && codeOf(r.body) === "billing_not_configured";
  const pass = BILLING === "configured" ? configured : BILLING === "unconfigured" ? unconfigured : configured || unconfigured;
  const detail = configured
    ? `200 purchaseUrl host ${new URL(parsed.data!.purchaseUrl).host}, plan ${parsed.data!.planId}`
    : `status ${r.status} code ${codeOf(r.body) ?? "-"}`;
  record("checkout", pass, detail);
}

async function main() {
  console.log(`smoke-billing against ${BASE}`);
  const e = await entitlement();
  await webhookUnsigned();
  await gating(e?.tier);
  await checkout();
  for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name.padEnd(26)} ${r.detail}`);
  const failed = results.filter((r) => !r.pass).length;
  console.log(failed ? `\n${failed} check(s) failed` : `\nall ${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err: unknown) => {
  console.error(`smoke-billing could not reach ${BASE}: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
