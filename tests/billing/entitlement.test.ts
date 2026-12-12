// Entitlement storage and gating mode (node B2).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Entitlement } from "../../lib/contracts";
import {
  DEMO_USER,
  FREE_ENTITLEMENT,
  entitlementKey,
  gatingMode,
  getEntitlement,
  setEntitlement,
} from "../../lib/platform/entitlement";
import { getStore } from "../../lib/store";

const PREMIUM: Entitlement = { tier: "premium", status: "active", source: "whop", whopMembershipId: "mem_test" };
let savedEnv: NodeJS.ProcessEnv;

beforeEach(async () => {
  savedEnv = { ...process.env };
  await getStore().delete(entitlementKey(DEMO_USER));
  await getStore().delete(entitlementKey("other"));
});
afterEach(() => {
  process.env = savedEnv;
});

describe("entitlement store", () => {
  it("keys are entitlement/<userId>", () => {
    expect(entitlementKey("demo")).toBe("entitlement/demo");
    expect(entitlementKey("u_1")).toBe("entitlement/u_1");
  });

  it("defaults to FREE_ENTITLEMENT", async () => {
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
    expect(await getEntitlement("other")).toEqual(FREE_ENTITLEMENT);
  });

  it("set then get round-trips under entitlement/<userId>", async () => {
    await setEntitlement(DEMO_USER, PREMIUM);
    expect(await getEntitlement()).toEqual(PREMIUM);
    expect(await getStore().get(entitlementKey(DEMO_USER))).toEqual(PREMIUM);
    expect(await getEntitlement("other")).toEqual(FREE_ENTITLEMENT);
  });

  it("an invalid stored value reads as free", async () => {
    await getStore().set(entitlementKey(DEMO_USER), { tier: "gold", status: "active" });
    expect(await getEntitlement()).toEqual(FREE_ENTITLEMENT);
  });

  it("setEntitlement rejects an invalid entitlement", async () => {
    await expect(setEntitlement(DEMO_USER, { tier: "gold" } as unknown as Entitlement)).rejects.toThrow();
    expect(await getStore().get(entitlementKey(DEMO_USER))).toBeUndefined();
  });
});

describe("gatingMode()", () => {
  const cases: [string | undefined, string | undefined, "enforce" | "bypass"][] = [
    ["enforce", undefined, "enforce"],
    ["enforce", "fixture", "enforce"],
    ["bypass", "live", "bypass"],
    ["bypass", "upload", "bypass"],
    [undefined, undefined, "bypass"],
    [undefined, "fixture", "bypass"],
    [undefined, "live", "enforce"],
    [undefined, "upload", "enforce"],
    ["other", "fixture", "bypass"],
    ["other", "live", "enforce"],
  ];
  it.each(cases)("PREMIUM_GATING=%s DATA_SOURCE=%s -> %s", (gating, source, expected) => {
    if (gating === undefined) delete process.env.PREMIUM_GATING;
    else process.env.PREMIUM_GATING = gating;
    if (source === undefined) delete process.env.DATA_SOURCE;
    else process.env.DATA_SOURCE = source;
    expect(gatingMode()).toBe(expected);
  });
});
