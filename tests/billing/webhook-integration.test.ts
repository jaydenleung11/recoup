// POST /api/whop/webhook against the REAL lib/platform/entitlement.ts (webhook.test.ts mocks it). No network.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "../../app/api/whop/webhook/route";
import { FREE_ENTITLEMENT, entitlementKey, getEntitlement } from "../../lib/platform/entitlement";
import { getStore } from "../../lib/store";
import { signedHeaders } from "./sign";

const SECRET = "ws_test_integration_FAKEsecret";
const saved = { ...process.env };
let seq = 0;

const send = (type: string, membershipId: string) => {
  const body = JSON.stringify({
    id: `evt_int_${seq}`,
    type,
    api_version: "v1",
    timestamp: "2026-12-12T00:00:00Z",
    data: { id: membershipId, variant_id: "plan_int", status: "active", metadata: { userId: "demo" }, current_period_end: "2027-01-12T00:00:00.000Z" },
  });
  return POST(new Request("http://test/api/whop/webhook", { method: "POST", body, headers: signedHeaders(SECRET, `msg_int_${++seq}`, body) }));
};

describe("webhook -> real entitlement store", () => {
  beforeEach(async () => {
    process.env.WHOP_WEBHOOK_SECRET = SECRET;
    process.env.WHOP_PREMIUM_PLAN_ID = "plan_int";
    await getStore().delete(entitlementKey("demo"));
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("activation grants premium, deactivation of the same membership revokes it", async () => {
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
    expect((await send("membership.activated", "mem_a")).status).toBe(200);
    expect(await getEntitlement()).toMatchObject({ tier: "premium", status: "active", source: "whop", whopMembershipId: "mem_a", renewsAt: "2027-01-12T00:00:00.000Z" });
    expect((await send("membership.deactivated", "mem_a")).status).toBe(200);
    expect(await getEntitlement()).toMatchObject({ tier: "free", status: "canceled", whopMembershipId: "mem_a" });
  });

  it("a late deactivation of an older membership does not downgrade a newer active one", async () => {
    await send("membership.activated", "mem_old");
    await send("membership.activated", "mem_new");
    expect((await send("membership.went_invalid", "mem_old")).status).toBe(200);
    expect(await getEntitlement()).toMatchObject({ tier: "premium", status: "active", whopMembershipId: "mem_new" });
  });
});
