// T12: payment.succeeded grants Premium (organisers' brief: free -> premium after one signed payment).
// POST /api/whop/webhook against the REAL lib/platform/entitlement.ts and store. Signed with signedHeaders. No network.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "../../app/api/whop/webhook/route";
import type { Entitlement } from "../../lib/contracts";
import { FREE_ENTITLEMENT, entitlementKey, getEntitlement, setEntitlement } from "../../lib/platform/entitlement";
import { getStore } from "../../lib/store";
import { signature, signedHeaders } from "./sign";

const SECRET = "ws_test_payment_FAKEsecret";
const PLAN = "plan_pay_premium";
const PERIOD_END = "2027-01-12T00:00:00.000Z";
const saved = { ...process.env };
let seq = 0;
const nextId = () => `msg_pay_${++seq}`;

const payment = (over: Record<string, unknown> = {}) => ({
  id: "pay_test_1",
  membership_id: "mem_pay_1",
  variant_id: PLAN,
  status: "paid",
  total: 4.99,
  metadata: { userId: "demo" },
  ...over,
});
const membership = (over: Record<string, unknown> = {}) => ({
  id: "mem_pay_1",
  variant_id: PLAN,
  status: "active",
  metadata: { userId: "demo" },
  current_period_end: PERIOD_END,
  ...over,
});
const event = (type: string, data?: unknown) =>
  JSON.stringify({ id: "evt_pay", type, api_version: "v1", timestamp: "2026-12-12T00:00:00Z", ...(data === undefined ? {} : { data }) });

const post = (body: string, headers: Record<string, string>) =>
  POST(new Request("http://test/api/whop/webhook", { method: "POST", headers, body }));
const send = (body: string, id = nextId(), ts?: number) => post(body, signedHeaders(SECRET, id, body, ts));
const read = async (res: Response) => ({ status: res.status, json: await res.json() });

const PREMIUM: Entitlement = { tier: "premium", status: "active", source: "whop", whopMembershipId: "mem_pay_1" };

beforeEach(async () => {
  process.env.WHOP_WEBHOOK_SECRET = SECRET;
  process.env.WHOP_PREMIUM_PLAN_ID = PLAN;
  await getStore().delete(entitlementKey("demo"));
});
afterEach(() => {
  process.env = { ...saved };
});

describe("payment.succeeded grants premium", () => {
  it("free -> premium after one signed payment.succeeded with metadata userId demo (the brief's flow)", async () => {
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
    const res = await send(event("payment.succeeded", payment()));
    expect(await read(res)).toEqual({ status: 200, json: { received: true } });
    expect(await getEntitlement()).toEqual(PREMIUM);
  });

  it("plan matches + no metadata (null) -> grants demo", async () => {
    expect((await send(event("payment.succeeded", payment({ metadata: null })))).status).toBe(200);
    expect(await getEntitlement()).toEqual(PREMIUM);
  });

  it("plan matches + metadata without userId ({}) -> grants demo", async () => {
    expect((await send(event("payment.succeeded", payment({ metadata: {} })))).status).toBe(200);
    expect(await getEntitlement()).toEqual(PREMIUM);
  });

  it("omits whopMembershipId when membership_id is null", async () => {
    expect((await send(event("payment.succeeded", payment({ membership_id: null })))).status).toBe(200);
    expect(await getEntitlement()).toEqual({ tier: "premium", status: "active", source: "whop" });
  });

  it("another plan with no metadata -> 200, no change", async () => {
    const res = await send(event("payment.succeeded", payment({ metadata: null, variant_id: "plan_other" })));
    expect(await read(res)).toEqual({ status: 200, json: { received: true } });
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
  });

  it("other plan EVEN WITH metadata userId demo -> 200, no change", async () => {
    const res = await send(event("payment.succeeded", payment({ variant_id: "plan_other" })));
    expect(await read(res)).toEqual({ status: 200, json: { received: true } });
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
  });

  it("null variant_id EVEN WITH metadata userId demo -> 200, no change", async () => {
    const res = await send(event("payment.succeeded", payment({ variant_id: null })));
    expect(await read(res)).toEqual({ status: 200, json: { received: true } });
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
  });

  it("WHOP_PREMIUM_PLAN_ID unset -> payment changes nothing (200)", async () => {
    delete process.env.WHOP_PREMIUM_PLAN_ID;
    const res = await send(event("payment.succeeded", payment()));
    expect(await read(res)).toEqual({ status: 200, json: { received: true } });
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
  });

  it("plan matches + metadata userId someone_else -> 200, ignored (no change)", async () => {
    const res = await send(event("payment.succeeded", payment({ metadata: { userId: "someone_else" } })));
    expect(res.status).toBe(200);
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
    expect(await getStore().get(entitlementKey("someone_else"))).toBeUndefined();
  });
});

describe("payment.succeeded renewsAt", () => {
  it("membership.activated (with current_period_end) then payment.succeeded for the same membership keeps renewsAt", async () => {
    expect((await send(event("membership.activated", membership()))).status).toBe(200);
    expect((await send(event("payment.succeeded", payment()))).status).toBe(200);
    expect(await getEntitlement()).toEqual({ ...PREMIUM, renewsAt: PERIOD_END });
  });

  it("preserves a stored renewsAt for the same whopMembershipId", async () => {
    await setEntitlement("demo", { tier: "free", status: "canceled", source: "whop", whopMembershipId: "mem_pay_1", renewsAt: PERIOD_END });
    expect((await send(event("payment.succeeded", payment()))).status).toBe(200);
    expect(await getEntitlement()).toEqual({ ...PREMIUM, renewsAt: PERIOD_END });
  });

  it("does not carry renewsAt over from a different membership", async () => {
    await setEntitlement("demo", { tier: "premium", status: "active", source: "whop", whopMembershipId: "mem_other", renewsAt: PERIOD_END });
    expect((await send(event("payment.succeeded", payment()))).status).toBe(200);
    expect(await getEntitlement()).toEqual(PREMIUM);
  });
});

describe("payment.succeeded idempotency and validation", () => {
  it("a second delivery with the same webhook-id is not reprocessed", async () => {
    const id = nextId();
    expect((await send(event("payment.succeeded", payment()), id)).status).toBe(200);
    expect(await getEntitlement()).toEqual(PREMIUM);
    // Same webhook-id, different content: must be a no-op.
    const res = await send(event("membership.deactivated", membership()), id);
    expect(await read(res)).toEqual({ status: 200, json: { received: true } });
    expect(await getEntitlement()).toEqual(PREMIUM);
  });

  it("a redelivery with the same webhook-id grants exactly once (store reset to free stays free)", async () => {
    const id = nextId();
    const body = event("payment.succeeded", payment());
    expect((await send(body, id)).status).toBe(200);
    expect(await getEntitlement()).toEqual(PREMIUM);
    await getStore().set(entitlementKey("demo"), FREE_ENTITLEMENT);
    const res = await send(body, id);
    expect(await read(res)).toEqual({ status: 200, json: { received: true } });
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
  });

  it("data missing -> 400 invalid_event, not marked processed; a corrected redelivery with the same id grants", async () => {
    const id = nextId();
    const res = await send(event("payment.succeeded"), id);
    expect(await read(res)).toMatchObject({ status: 400, json: { code: "invalid_event" } });
    expect(await getStore().get(`whop/event/${id}`)).toBeUndefined();
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
    expect((await send(event("payment.succeeded", payment()), id)).status).toBe(200);
    expect(await getEntitlement()).toEqual(PREMIUM);
  });

  it("id not a string -> 400 invalid_event, not marked processed; a corrected redelivery with the same id grants", async () => {
    const id = nextId();
    const res = await send(event("payment.succeeded", payment({ id: 123 })), id);
    expect(await read(res)).toMatchObject({ status: 400, json: { code: "invalid_event" } });
    expect(await getStore().get(`whop/event/${id}`)).toBeUndefined();
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
    expect((await send(event("payment.succeeded", payment()), id)).status).toBe(200);
    expect(await getEntitlement()).toEqual(PREMIUM);
  });
});

describe("payment.succeeded verification", () => {
  it("unsigned -> 401, entitlement stays free", async () => {
    const res = await post(event("payment.succeeded", payment()), { "content-type": "application/json" });
    expect(await read(res)).toMatchObject({ status: 401, json: { code: "invalid_signature" } });
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
  });

  it("forged (wrong secret) -> 401, entitlement stays free", async () => {
    const body = event("payment.succeeded", payment());
    const res = await post(body, signedHeaders("ws_test_attacker_secret", nextId(), body));
    expect(res.status).toBe(401);
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
  });

  it("stale timestamp -> 401, entitlement stays free", async () => {
    const body = event("payment.succeeded", payment());
    const id = nextId();
    const oldTs = Math.floor(Date.now() / 1000) - 60 * 60;
    const res = await post(body, {
      "content-type": "application/json",
      "webhook-id": id,
      "webhook-timestamp": String(oldTs),
      "webhook-signature": signature(SECRET, id, oldTs, body),
    });
    expect(res.status).toBe(401);
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
  });
});

describe("membership events regression", () => {
  it("membership.activated still grants premium with renewsAt", async () => {
    expect((await send(event("membership.activated", membership()))).status).toBe(200);
    expect(await getEntitlement()).toEqual({ ...PREMIUM, renewsAt: PERIOD_END });
  });
});
