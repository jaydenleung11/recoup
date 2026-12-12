// T12: whop() is sandbox-only. WHOP_ENVIRONMENT unset/"sandbox" -> Sandbox; anything else -> BillingNotConfigured (501). SDK mocked; no network.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ create: vi.fn(), ctorOptions: [] as unknown[] }));

vi.mock("@whop/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@whop/sdk")>();
  class FakeWhopClient {
    checkoutConfigurations = { create: sdk.create };
    constructor(options: unknown) {
      sdk.ctorOptions.push(options);
    }
  }
  return { ...actual, WhopClient: FakeWhopClient };
});

import { WhopEnvironment } from "@whop/sdk";
import { POST } from "../../app/api/billing/checkout/route";
import { BillingNotConfigured, whop } from "../../lib/platform/whop";

const ENV_KEYS = ["WHOP_API_KEY", "WHOP_PREMIUM_PLAN_ID", "WHOP_COMPANY_ID", "WHOP_CHECKOUT_REDIRECT_URL", "WHOP_ENVIRONMENT"] as const;
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  process.env.WHOP_API_KEY = "test-key";
  sdk.create.mockReset();
  sdk.ctorOptions.length = 0;
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const environments = () => sdk.ctorOptions.map((o) => (o as { environment?: unknown }).environment);

describe("whop() environment", () => {
  it("WHOP_ENVIRONMENT unset -> Sandbox", () => {
    whop();
    expect(environments()).toEqual([WhopEnvironment.Sandbox]);
  });

  it('WHOP_ENVIRONMENT="sandbox" -> Sandbox', () => {
    process.env.WHOP_ENVIRONMENT = "sandbox";
    whop();
    expect(environments()).toEqual([WhopEnvironment.Sandbox]);
  });

  it.each(["production", "prod", "Production", "live"])('WHOP_ENVIRONMENT="%s" -> throws BillingNotConfigured, client never constructed', (value) => {
    process.env.WHOP_ENVIRONMENT = value;
    expect(() => whop()).toThrow(BillingNotConfigured);
    expect(sdk.ctorOptions).toEqual([]);
  });

  it("the constructor never receives WhopEnvironment.Production", () => {
    for (const value of [undefined, "sandbox", "production", "prod"]) {
      if (value === undefined) delete process.env.WHOP_ENVIRONMENT;
      else process.env.WHOP_ENVIRONMENT = value;
      try {
        whop();
      } catch {
        /* non-sandbox values must throw */
      }
    }
    expect(environments()).not.toContain(WhopEnvironment.Production);
    expect(environments().every((e) => e === WhopEnvironment.Sandbox)).toBe(true);
    expect(sdk.ctorOptions).toHaveLength(2);
  });
});

describe("POST /api/billing/checkout with a non-sandbox environment", () => {
  it.each(["production", "prod"])('WHOP_ENVIRONMENT="%s" -> 501 billing_not_configured, no SDK call', async (value) => {
    process.env.WHOP_PREMIUM_PLAN_ID = "plan_test123";
    process.env.WHOP_ENVIRONMENT = value;
    sdk.create.mockResolvedValue({ id: "ch_1", purchase_url: "https://whop.com/checkout/ch_1" });
    const res = await POST();
    const json = await res.json();
    expect(res.status).toBe(501);
    expect(json.code).toBe("billing_not_configured");
    expect(JSON.stringify(json)).not.toContain("test-key");
    expect(sdk.create).not.toHaveBeenCalled();
    expect(sdk.ctorOptions).toEqual([]);
  });

  it("sandbox still creates a checkout (regression)", async () => {
    process.env.WHOP_PREMIUM_PLAN_ID = "plan_test123";
    process.env.WHOP_ENVIRONMENT = "sandbox";
    sdk.create.mockResolvedValue({ id: "ch_2", purchase_url: "https://sandbox.whop.com/checkout/ch_2" });
    const res = await POST();
    expect(res.status).toBe(200);
    expect(environments()).toEqual([WhopEnvironment.Sandbox]);
  });
});
