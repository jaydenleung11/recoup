// Premium gating on GET /api/market and GET /api/renewal (node B2).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Entitlement } from "../../lib/contracts";
import { DEMO_USER, entitlementKey, requirePremium, setEntitlement } from "../../lib/platform/entitlement";
import { getStore } from "../../lib/store";

// connection() needs a Next request context; outside one it would throw.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const { GET: marketGET } = await import("../../app/api/market/route");
const { GET: renewalGET } = await import("../../app/api/renewal/route");

const routes = { market: marketGET, renewal: renewalGET } as const;
const req = (name: string) => new Request(`http://test/api/${name}`);
const premium = (status: Entitlement["status"]): Entitlement => ({ tier: "premium", status, source: "whop" });

let savedEnv: NodeJS.ProcessEnv;
beforeEach(async () => {
  savedEnv = { ...process.env };
  delete process.env.PREMIUM_GATING;
  delete process.env.DATA_SOURCE;
  await getStore().delete(entitlementKey(DEMO_USER));
});
afterEach(() => {
  process.env = savedEnv;
});

describe.each(Object.entries(routes))("GET /api/%s", (name, GET) => {
  it("enforce + free -> 402 premium_required", async () => {
    process.env.PREMIUM_GATING = "enforce";
    const res = await GET(req(name));
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ code: "premium_required" });
  });

  it("enforce by default outside fixture mode + free -> 402", async () => {
    process.env.DATA_SOURCE = "live";
    const res = await GET(req(name));
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ code: "premium_required" });
  });

  it("enforce + premium active -> 200", async () => {
    process.env.PREMIUM_GATING = "enforce";
    await setEntitlement(DEMO_USER, premium("active"));
    expect((await GET(req(name))).status).toBe(200);
  });

  it.each(["canceled", "past_due", "none"] as const)("enforce + premium %s -> 402", async (status) => {
    process.env.PREMIUM_GATING = "enforce";
    await setEntitlement(DEMO_USER, premium(status));
    const res = await GET(req(name));
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ code: "premium_required" });
  });

  it("bypass (fixture demo) + free -> 200", async () => {
    process.env.DATA_SOURCE = "fixture";
    expect((await GET(req(name))).status).toBe(200);
  });
});

describe("requirePremium()", () => {
  it("returns null when bypassed, a 402 when enforced and free", async () => {
    process.env.PREMIUM_GATING = "bypass";
    expect(await requirePremium(req("x"))).toBeNull();
    process.env.PREMIUM_GATING = "enforce";
    const res = await requirePremium(req("x"));
    expect(res?.status).toBe(402);
    expect(await res?.json()).toEqual({ code: "premium_required", error: "Recoup Premium is required for this feature" });
  });
});
