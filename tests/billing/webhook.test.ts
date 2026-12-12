// POST /api/whop/webhook: signature verification, idempotency, event -> Entitlement mapping. No network.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Entitlement } from "../../lib/contracts";
import { getStore } from "../../lib/store";
import { signature, signedHeaders } from "./sign";

// B2 owns lib/platform/entitlement.ts; use an in-memory implementation over getStore() here.
vi.mock("@/lib/platform/entitlement", async () => {
  const { getStore } = await import("../../lib/store");
  const FREE: Entitlement = { tier: "free", status: "none", source: "demo" };
  return {
    DEMO_USER: "demo",
    setEntitlement: async (userId: string, e: Entitlement) => getStore().set(`entitlement/${userId}`, e),
    getEntitlement: async (userId = "demo") => (await getStore().get<Entitlement>(`entitlement/${userId}`)) ?? FREE,
  };
});

const { POST } = await import("../../app/api/whop/webhook/route");

const SECRET = "ws_test_0123456789abcdefFAKEsecret";
const PLAN = "plan_test_premium";
const PERIOD_END = "2027-01-12T00:00:00.000Z";

const membership = (over: Record<string, unknown> = {}) => ({
  id: "mem_test_1",
  variant_id: PLAN,
  status: "active",
  metadata: { userId: "demo" },
  current_period_end: PERIOD_END,
  ...over,
});
const event = (type: string, data: unknown = membership()) =>
  JSON.stringify({ id: "evt_1", type, api_version: "v1", timestamp: "2026-12-12T00:00:00Z", data });

let seq = 0;
const nextId = () => `msg_test_${++seq}`;

const post = (body: string, headers: Record<string, string>) =>
  POST(new Request("http://test/api/whop/webhook", { method: "POST", headers, body }));
const send = (body: string, id = nextId(), ts?: number) => post(body, signedHeaders(SECRET, id, body, ts));
const read = async (res: Response) => ({ status: res.status, json: await res.json() });
const entitlement = () => getStore().get<Entitlement>("entitlement/demo");

beforeEach(async () => {
  vi.stubEnv("WHOP_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("WHOP_PREMIUM_PLAN_ID", PLAN);
  const store = getStore();
  for (const k of [...(await store.list("entitlement/")), ...(await store.list("whop/event/"))]) await store.delete(k);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const PREMIUM: Entitlement = {
  tier: "premium",
  status: "active",
  source: "whop",
  whopMembershipId: "mem_test_1",
  renewsAt: PERIOD_END,
};

describe("verification", () => {
  it("unsigned request -> 401 invalid_signature, store untouched", async () => {
    const res = await post(event("membership.activated"), { "content-type": "application/json" });
    expect(await read(res)).toMatchObject({ status: 401, json: { code: "invalid_signature" } });
    expect(await entitlement()).toBeUndefined();
    expect(await getStore().list("whop/event/")).toEqual([]);
  });

  it("wrong signature -> 401", async () => {
    const body = event("membership.activated");
    const res = await post(body, signedHeaders("ws_test_some_other_secret", nextId(), body));
    expect(await read(res)).toMatchObject({ status: 401, json: { code: "invalid_signature" } });
    expect(await entitlement()).toBeUndefined();
  });

  it("stale timestamp (older than 5 min tolerance) -> 401", async () => {
    const res = await send(event("membership.activated"), nextId(), Math.floor(Date.now() / 1000) - 10 * 60);
    expect(res.status).toBe(401);
    expect(await entitlement()).toBeUndefined();
  });

  it("tampered body -> 401", async () => {
    const body = event("membership.activated");
    const headers = signedHeaders(SECRET, nextId(), body);
    const res = await post(event("membership.activated", membership({ id: "mem_attacker" })), headers);
    expect(res.status).toBe(401);
    expect(await entitlement()).toBeUndefined();
  });

  it("missing secret -> 501 webhook_not_configured", async () => {
    vi.stubEnv("WHOP_WEBHOOK_SECRET", "");
    const res = await send(event("membership.activated"));
    expect(await read(res)).toMatchObject({ status: 501, json: { code: "webhook_not_configured" } });
    expect(await entitlement()).toBeUndefined();
  });

  it("replay of an old captured delivery outside tolerance -> 401", async () => {
    const body = event("membership.activated");
    const id = nextId();
    const oldTs = Math.floor(Date.now() / 1000) - 60 * 60;
    const captured = {
      "webhook-id": id,
      "webhook-timestamp": String(oldTs),
      "webhook-signature": signature(SECRET, id, oldTs, body),
    };
    expect((await post(body, captured)).status).toBe(401);
    expect(await entitlement()).toBeUndefined();
    expect(await getStore().get(`whop/event/${id}`)).toBeUndefined();
  });
});

describe("events", () => {
  it("membership.activated with metadata.userId demo -> premium/active/whop", async () => {
    const id = nextId();
    const res = await send(event("membership.activated"), id);
    expect(await read(res)).toEqual({ status: 200, json: { received: true } });
    expect(await entitlement()).toEqual(PREMIUM);
    const recorded = await getStore().get<Record<string, unknown>>(`whop/event/${id}`);
    expect(Object.keys(recorded ?? {}).sort()).toEqual(["processedAt", "type"]);
    expect(recorded?.type).toBe("membership.activated");
  });

  it("duplicate webhook-id is not reprocessed", async () => {
    const id = nextId();
    expect((await send(event("membership.activated"), id)).status).toBe(200);
    const res = await send(event("membership.deactivated"), id);
    expect(await read(res)).toEqual({ status: 200, json: { received: true } });
    expect(await entitlement()).toEqual(PREMIUM);
  });

  it.each(["membership.deactivated", "membership.went_invalid"])("%s -> free/canceled", async (type) => {
    await send(event("membership.activated"));
    expect((await send(event(type))).status).toBe(200);
    expect(await entitlement()).toEqual({
      tier: "free",
      status: "canceled",
      source: "whop",
      whopMembershipId: "mem_test_1",
    });
  });

  it("membership.went_valid -> premium", async () => {
    await send(event("membership.deactivated"));
    expect((await send(event("membership.went_valid"))).status).toBe(200);
    expect(await entitlement()).toEqual(PREMIUM);
  });

  it("omits renewsAt when current_period_end is not a valid ISO datetime", async () => {
    await send(event("membership.activated", membership({ current_period_end: null })));
    expect(await entitlement()).toEqual({ tier: "premium", status: "active", source: "whop", whopMembershipId: "mem_test_1" });
  });

  it("payment.succeeded -> no change", async () => {
    await send(event("membership.activated"));
    const res = await send(event("payment.succeeded", { id: "pay_test_1", total: 499 }));
    expect(await read(res)).toEqual({ status: 200, json: { received: true } });
    expect(await entitlement()).toEqual(PREMIUM);
  });

  it("unknown type -> 200, no change, still recorded", async () => {
    const id = nextId();
    const res = await send(event("refund.created", { id: "x" }), id);
    expect(await read(res)).toEqual({ status: 200, json: { received: true } });
    expect(await entitlement()).toBeUndefined();
    expect(await getStore().get(`whop/event/${id}`)).toMatchObject({ type: "refund.created" });
  });

  it("falls back to demo via variant_id === WHOP_PREMIUM_PLAN_ID when metadata has no userId", async () => {
    await send(event("membership.activated", membership({ metadata: {} })));
    expect(await entitlement()).toEqual(PREMIUM);
  });

  it("other plan with no userId metadata -> ignored", async () => {
    const id = nextId();
    const res = await send(event("membership.activated", membership({ metadata: {}, variant_id: "plan_other" })), id);
    expect(res.status).toBe(200);
    expect(await entitlement()).toBeUndefined();
    expect(await getStore().get(`whop/event/${id}`)).toBeDefined();
  });

  it("non-demo userId -> ignored", async () => {
    const res = await send(event("membership.activated", membership({ metadata: { userId: "someone_else" } })));
    expect(res.status).toBe(200);
    expect(await getStore().list("entitlement/")).toEqual([]);
  });

  it("malformed membership data -> 400 invalid_event and not marked processed", async () => {
    const id = nextId();
    const res = await send(event("membership.activated", { variant_id: PLAN }), id);
    expect(await read(res)).toMatchObject({ status: 400, json: { code: "invalid_event" } });
    expect(await getStore().get(`whop/event/${id}`)).toBeUndefined();
    // A fixed redelivery with the same webhook-id still applies.
    expect((await send(event("membership.activated"), id)).status).toBe(200);
    expect(await entitlement()).toEqual(PREMIUM);
  });
});
