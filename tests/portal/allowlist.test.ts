// Portal allowlist (MOCK PORTAL ONLY), PortalError codes, getStringClient. Spec: docs/lane2-portal-spec.md.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SITE, loadAllowlist, loadErrors, loadString, stubPortalEnv } from "./helpers";

beforeEach(() => {
  stubPortalEnv();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function expectRefused(raw: string) {
  const { assertAllowedPortalUrl } = await loadAllowlist();
  let caught: unknown;
  try {
    assertAllowedPortalUrl(raw);
  } catch (err) {
    caught = err;
  }
  expect(caught, `expected ${raw} to be refused`).toBeInstanceOf(Error);
  const err = caught as Error & { code?: string };
  expect(err.code).toBe("portal_not_allowed");
  expect(err.message).toBe("portal_not_allowed");
}

describe("allowedPortalHost", () => {
  it("is the host of process.env.URL", async () => {
    const { allowedPortalHost } = await loadAllowlist();
    expect(allowedPortalHost()).toBe("recoup.test");
  });

  it("PORTAL_ALLOWED_HOST wins over URL", async () => {
    vi.stubEnv("PORTAL_ALLOWED_HOST", "portal.recoup.test");
    const { allowedPortalHost } = await loadAllowlist();
    expect(allowedPortalHost()).toBe("portal.recoup.test");
  });

  it("falls back to DEPLOY_PRIME_URL's host when URL is unset", async () => {
    vi.stubEnv("URL", undefined);
    vi.stubEnv("DEPLOY_PRIME_URL", "https://deploy-preview-7--recoup.netlify.app");
    const { allowedPortalHost } = await loadAllowlist();
    expect(allowedPortalHost()).toBe("deploy-preview-7--recoup.netlify.app");
  });

  it("is undefined when nothing is configured", async () => {
    vi.stubEnv("URL", undefined);
    const { allowedPortalHost } = await loadAllowlist();
    expect(allowedPortalHost()).toBeUndefined();
  });
});

describe("assertAllowedPortalUrl", () => {
  it.each([`${SITE}/api/demo-portal/login`, `${SITE}/api/demo-portal/invoices`, `${SITE}/api/demo-portal/invoice?x=1`])(
    "accepts the deployment's own demo portal: %s",
    async (raw) => {
      const { assertAllowedPortalUrl } = await loadAllowlist();
      const url = assertAllowedPortalUrl(raw);
      expect(url).toBeInstanceOf(URL);
      expect(url.host).toBe("recoup.test");
      expect(url.pathname.startsWith("/api/demo-portal/")).toBe(true);
    },
  );

  it.each([
    ["another host", "https://evil.test/api/demo-portal/login"],
    ["a real resident portal", "https://residents.example-property.com/login"],
    ["a suffix-spoofed host", "https://recoup.test.evil.test/api/demo-portal/login"],
    ["a prefix-spoofed host", "https://evilrecoup.test/api/demo-portal/login"],
    ["a subdomain of the allowed host", "https://portal.recoup.test/api/demo-portal/login"],
    ["the allowed host on another port", "https://recoup.test:8443/api/demo-portal/login"],
    ["another path on the allowed host", `${SITE}/api/inquiries`],
    ["the site root", `${SITE}/`],
    ["a lookalike path", `${SITE}/api/demo-portalx/login`],
    ["the bare demo-portal path without a slash", `${SITE}/api/demo-portal`],
    ["a path that normalizes out of the demo portal", `${SITE}/api/demo-portal/../inquiries`],
    ["http on a non-localhost host", "http://recoup.test/api/demo-portal/login"],
    ["credentials in the URL", "https://user:pass@recoup.test/api/demo-portal/login"],
    ["a username in the URL", "https://user@recoup.test/api/demo-portal/login"],
    ["a javascript: URL", "javascript:alert(1)"],
    ["a file: URL", "file:///etc/passwd"],
    ["garbage", "not a url"],
    ["an empty string", ""],
  ])("refuses %s", async (_label, raw) => {
    await expectRefused(raw);
  });

  it("refuses everything when no allowed host is configured", async () => {
    vi.stubEnv("URL", undefined);
    await expectRefused(`${SITE}/api/demo-portal/login`);
    await expectRefused("http://localhost:3000/api/demo-portal/login");
  });

  it("allows http only for localhost / 127.0.0.1", async () => {
    const { assertAllowedPortalUrl } = await loadAllowlist();
    vi.stubEnv("URL", "http://localhost:3000");
    expect(assertAllowedPortalUrl("http://localhost:3000/api/demo-portal/login").host).toBe("localhost:3000");
    vi.stubEnv("URL", "http://127.0.0.1:8888");
    expect(assertAllowedPortalUrl("http://127.0.0.1:8888/api/demo-portal/login").host).toBe("127.0.0.1:8888");
    // localhost is still bound to the allowed host
    await expectRefused("http://localhost:3001/api/demo-portal/login");
  });

  it("the error message never echoes the URL", async () => {
    const { assertAllowedPortalUrl } = await loadAllowlist();
    try {
      assertAllowedPortalUrl("https://user:SECRET-PASS@evil.test/api/demo-portal/login");
      expect.unreachable();
    } catch (err) {
      expect(String((err as Error).message)).not.toContain("SECRET-PASS");
      expect(String((err as Error).message)).not.toContain("evil.test");
    }
  });
});

describe("defaultPortalUrl", () => {
  it("is https://<allowed host>/api/demo-portal/login and is itself allowed", async () => {
    const { defaultPortalUrl, assertAllowedPortalUrl } = await loadAllowlist();
    expect(defaultPortalUrl()).toBe("https://recoup.test/api/demo-portal/login");
    expect(() => assertAllowedPortalUrl(defaultPortalUrl())).not.toThrow();
  });

  it("uses http for localhost", async () => {
    vi.stubEnv("URL", "http://localhost:3000");
    const { defaultPortalUrl } = await loadAllowlist();
    expect(defaultPortalUrl()).toBe("http://localhost:3000/api/demo-portal/login");
  });
});

describe("lib/portal/errors", () => {
  it("PortalError carries the code and its message is the code only", async () => {
    const { PortalError } = await loadErrors();
    const err = new PortalError("signin_expired");
    expect(err).toBeInstanceOf(Error);
    expect(err.code).toBe("signin_expired");
    expect(err.message).toBe("signin_expired");
  });

  it("PORTAL_ERROR_CODES lists every documented code", async () => {
    const { PORTAL_ERROR_CODES } = await loadErrors();
    for (const code of [
      "portal_not_allowed",
      "portal_unavailable",
      "concurrency_limit",
      "rate_limited",
      "credits_exhausted",
      "session_ended",
      "handoff_open",
      "takeover_in_progress",
      "signin_expired",
      "signin_failed",
      "signin_canceled",
      "signin_not_verified",
      "timeout",
      "download_failed",
      "unsupported_file_type",
      "payload_too_large",
      "checksum_mismatch",
      "extraction_failed",
      "snapshot_incomplete",
      "portal_error",
    ]) {
      expect(PORTAL_ERROR_CODES).toContain(code);
    }
  });
});

describe("getStringClient", () => {
  it("throws PortalError portal_unavailable when STRING_API_KEY is unset", async () => {
    vi.stubEnv("STRING_API_KEY", undefined);
    const { getStringClient } = await loadString();
    try {
      getStringClient();
      expect.unreachable();
    } catch (err) {
      expect((err as { code?: string }).code).toBe("portal_unavailable");
      expect((err as Error).message).toBe("portal_unavailable");
    }
  });

  it("returns a StringClient when STRING_API_KEY is set", async () => {
    const { getStringClient, StringClient } = await loadString();
    expect(getStringClient()).toBeInstanceOf(StringClient);
  });
});
