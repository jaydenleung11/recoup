import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkCredentials,
  configuredCredentials,
  createSession,
  prefillCredentials,
  safeNext,
  SESSION_TTL_SECONDS,
  verifySession,
} from "@/lib/demo-auth";

afterEach(() => vi.unstubAllEnvs());

describe("demo credentials", () => {
  it("seeds credentials and prefills them in demo mode", () => {
    vi.stubEnv("DATA_SOURCE", "fixture");
    vi.stubEnv("DEMO_EMAIL", "");
    vi.stubEnv("DEMO_PASSWORD", "");
    expect(configuredCredentials()).toEqual({ email: "demo@recoup.app", password: "recoup-demo" });
    expect(prefillCredentials()).not.toBeNull();
    expect(checkCredentials("DEMO@recoup.app ", "recoup-demo")).toBe(true);
    expect(checkCredentials("demo@recoup.app", "wrong")).toBe(false);
    expect(checkCredentials("someone@else.com", "recoup-demo")).toBe(false);
  });

  it("has no default credentials and no prefill when real data is behind the app", () => {
    vi.stubEnv("DATA_SOURCE", "live");
    vi.stubEnv("DEMO_EMAIL", "");
    vi.stubEnv("DEMO_PASSWORD", "");
    expect(configuredCredentials()).toBeNull();
    expect(prefillCredentials()).toBeNull();
    expect(checkCredentials("demo@recoup.app", "recoup-demo")).toBe(false);
  });

  it("honours env overrides and never prefills them outside demo mode", () => {
    vi.stubEnv("DATA_SOURCE", "live");
    vi.stubEnv("DEMO_EMAIL", "team@recoup.app");
    vi.stubEnv("DEMO_PASSWORD", "s3cret");
    expect(checkCredentials("team@recoup.app", "s3cret")).toBe(true);
    expect(prefillCredentials()).toBeNull();
  });
});

describe("session cookie", () => {
  it("round-trips, and rejects tampering, bad shapes and expiry", () => {
    vi.stubEnv("DATA_SOURCE", "fixture");
    const now = Date.UTC(2026, 11, 12, 12);
    const token = createSession("demo@recoup.app", now);
    expect(token).toBeTruthy();
    expect(verifySession(token!, now + 1000)).toEqual({ email: "demo@recoup.app" });

    const [payload, signature] = token!.split(".");
    const forged = Buffer.from(JSON.stringify({ e: "admin@recoup.app", x: 9_999_999_999 })).toString("base64url");
    expect(verifySession(`${forged}.${signature}`, now)).toBeNull();
    expect(verifySession(`${payload}.${signature}x`, now)).toBeNull();
    expect(verifySession(`${payload}.${signature}.extra`, now)).toBeNull();
    expect(verifySession("garbage", now)).toBeNull();
    expect(verifySession(undefined, now)).toBeNull();
    expect(verifySession(token!, now + (SESSION_TTL_SECONDS + 1) * 1000)).toBeNull();
  });

  it("is invalidated when the secret changes, and cannot be issued without one outside demo mode", () => {
    vi.stubEnv("DATA_SOURCE", "fixture");
    vi.stubEnv("SESSION_SECRET", "one");
    const token = createSession("demo@recoup.app")!;
    vi.stubEnv("SESSION_SECRET", "two");
    expect(verifySession(token)).toBeNull();

    vi.stubEnv("DATA_SOURCE", "live");
    vi.stubEnv("SESSION_SECRET", "");
    expect(createSession("demo@recoup.app")).toBeNull();
  });
});

describe("safeNext", () => {
  it("allows same-site relative paths only", () => {
    expect(safeNext("/dashboard?fixture=issues")).toBe("/dashboard?fixture=issues");
    expect(safeNext("//evil.com")).toBeUndefined();
    expect(safeNext("/\\evil.com")).toBeUndefined();
    expect(safeNext("https://evil.com")).toBeUndefined();
    expect(safeNext("evil")).toBeUndefined();
    expect(safeNext("/login?next=/x")).toBeUndefined();
    expect(safeNext(undefined)).toBeUndefined();
  });
});
