// T12: scripts/whop-check.ts reports the Whop environment and whether the key belongs to a business (biz_) account,
// without printing the key or the full account id. SDK mocked; no network.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ me: vi.fn(), ctorOptions: [] as unknown[] }));

vi.mock("@whop/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@whop/sdk")>();
  class FakeWhopClient {
    accounts = { me: sdk.me };
    constructor(options: unknown) {
      sdk.ctorOptions.push(options);
    }
  }
  return { ...actual, WhopClient: FakeWhopClient };
});

import { WhopEnvironment } from "@whop/sdk";
import { checkWhopAccount, formatCheck } from "../../scripts/whop-check";

const FAKE_KEY = "whop_test_FAKE_api_key_do_not_print_123";
const ENV_KEYS = ["WHOP_API_KEY", "WHOP_ENVIRONMENT"] as const;
let saved: Record<string, string | undefined>;

const client = (id: string) => ({ accounts: { me: async () => ({ id }) } });

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  process.env.WHOP_API_KEY = FAKE_KEY;
  sdk.me.mockReset();
  sdk.ctorOptions.length = 0;
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("checkWhopAccount", () => {
  it("biz_ account id -> isBusiness true", async () => {
    expect(await checkWhopAccount(client("biz_abc123"))).toEqual({ environment: "sandbox", isBusiness: true });
  });

  it("non-biz account id -> isBusiness false", async () => {
    expect(await checkWhopAccount(client("user_abc123"))).toEqual({ environment: "sandbox", isBusiness: false });
  });

  it("reports WHOP_ENVIRONMENT, defaulting to sandbox", async () => {
    expect((await checkWhopAccount(client("biz_x"))).environment).toBe("sandbox");
    process.env.WHOP_ENVIRONMENT = "sandbox";
    expect((await checkWhopAccount(client("biz_x"))).environment).toBe("sandbox");
  });

  it("with no client it uses whop() from lib/platform/whop.ts (sandbox client)", async () => {
    sdk.me.mockResolvedValue({ id: "biz_from_sdk" });
    expect(await checkWhopAccount()).toEqual({ environment: "sandbox", isBusiness: true });
    expect(sdk.me).toHaveBeenCalledTimes(1);
    expect(sdk.ctorOptions).toEqual([{ token: FAKE_KEY, environment: WhopEnvironment.Sandbox }]);
  });
});

describe("formatCheck", () => {
  it("prints the environment and biz_ok for a business account", () => {
    expect(formatCheck({ environment: "sandbox", isBusiness: true })).toBe("whop-check: environment=sandbox account=biz_ok");
  });

  it("prints NOT_biz for a non-business account", () => {
    expect(formatCheck({ environment: "sandbox", isBusiness: false })).toBe("whop-check: environment=sandbox account=NOT_biz");
  });

  it("never includes the API key or the full account id", async () => {
    const fullId = "biz_FULLSECRETACCOUNTID987";
    const line = formatCheck(await checkWhopAccount(client(fullId)));
    expect(line).toContain("environment=sandbox");
    expect(line).not.toContain(FAKE_KEY);
    expect(line).not.toContain(fullId);
    const userLine = formatCheck(await checkWhopAccount(client("user_FULLSECRETUSERID")));
    expect(userLine).not.toContain(FAKE_KEY);
    expect(userLine).not.toContain("user_FULLSECRETUSERID");
  });
});
