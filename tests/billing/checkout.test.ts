// Whop checkout (node B1): lib/platform/whop.ts + POST /api/billing/checkout. SDK mocked; no network.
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

import { WhopEnvironment, WhopError } from "@whop/sdk";
import { POST } from "../../app/api/billing/checkout/route";
import { BillingNotConfigured, createCheckout, whop } from "../../lib/platform/whop";

const ENV_KEYS = ["WHOP_API_KEY", "WHOP_PREMIUM_PLAN_ID", "WHOP_COMPANY_ID", "WHOP_CHECKOUT_REDIRECT_URL"] as const;
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  sdk.create.mockReset();
  sdk.ctorOptions.length = 0;
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const configure = () => {
  process.env.WHOP_API_KEY = "test-key";
  process.env.WHOP_PREMIUM_PLAN_ID = "plan_test123";
};
const post = async () => {
  const res = await POST();
  return { status: res.status, json: await res.json() };
};

describe("POST /api/billing/checkout: not configured", () => {
  it("501 billing_not_configured when both env vars are missing", async () => {
    const { status, json } = await post();
    expect(status).toBe(501);
    expect(json.code).toBe("billing_not_configured");
    expect(json.error).toContain("WHOP_API_KEY");
    expect(json.error).toContain("WHOP_PREMIUM_PLAN_ID");
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it("501 when only WHOP_API_KEY is missing", async () => {
    process.env.WHOP_PREMIUM_PLAN_ID = "plan_test123";
    const { status, json } = await post();
    expect(status).toBe(501);
    expect(json.code).toBe("billing_not_configured");
    expect(json.error).toContain("WHOP_API_KEY");
    expect(json.error).not.toContain("WHOP_PREMIUM_PLAN_ID");
  });

  it("501 when only WHOP_PREMIUM_PLAN_ID is missing, without leaking the key", async () => {
    process.env.WHOP_API_KEY = "test-key";
    const { status, json } = await post();
    expect(status).toBe(501);
    expect(json.code).toBe("billing_not_configured");
    expect(json.error).toContain("WHOP_PREMIUM_PLAN_ID");
    expect(JSON.stringify(json)).not.toContain("test-key");
  });
});

describe("POST /api/billing/checkout: configured", () => {
  it("creates a sandbox checkout for the plan with metadata and no fee fields", async () => {
    configure();
    sdk.create.mockResolvedValue({ id: "ch_1", purchase_url: "https://sandbox.whop.com/checkout/ch_1" });
    const { status, json } = await post();
    expect(status).toBe(200);
    expect(json).toEqual({
      purchaseUrl: "https://sandbox.whop.com/checkout/ch_1",
      planId: "plan_test123",
      environment: "sandbox",
    });
    expect(sdk.create).toHaveBeenCalledTimes(1);
    const request = sdk.create.mock.calls[0][0];
    expect(request).toEqual({ variant_id: "plan_test123", metadata: { userId: "demo" } });
    expect(request).not.toHaveProperty("variant");
    expect(JSON.stringify(request)).not.toContain("fee");
  });

  it("passes account_id and redirect_url only when set", async () => {
    configure();
    process.env.WHOP_COMPANY_ID = "biz_test";
    process.env.WHOP_CHECKOUT_REDIRECT_URL = "https://example.test/premium";
    sdk.create.mockResolvedValue({ purchase_url: "https://sandbox.whop.com/checkout/ch_2" });
    await createCheckout("demo");
    expect(sdk.create.mock.calls[0][0]).toEqual({
      variant_id: "plan_test123",
      metadata: { userId: "demo" },
      account_id: "biz_test",
      redirect_url: "https://example.test/premium",
    });
  });

  it("502 checkout_unavailable when Whop returns no purchase_url", async () => {
    configure();
    sdk.create.mockResolvedValue({ id: "ch_3", purchase_url: null });
    const { status, json } = await post();
    expect(status).toBe(502);
    expect(json.code).toBe("checkout_unavailable");
  });

  it("502 checkout_failed when the SDK throws, without echoing the upstream body", async () => {
    configure();
    sdk.create.mockRejectedValue(new WhopError({ message: "upstream secret detail", statusCode: 400, body: { detail: "upstream secret detail" } }));
    const { status, json } = await post();
    expect(status).toBe(502);
    expect(json).toEqual({ code: "checkout_failed", error: "Whop checkout could not be created" });
  });
});

describe("whop()", () => {
  it("throws BillingNotConfigured without WHOP_API_KEY", () => {
    expect(() => whop()).toThrow(BillingNotConfigured);
  });

  it("uses the sandbox environment with the API key as token", () => {
    process.env.WHOP_API_KEY = "test-key";
    whop();
    expect(sdk.ctorOptions[0]).toEqual({ token: "test-key", environment: WhopEnvironment.Sandbox });
  });
});
