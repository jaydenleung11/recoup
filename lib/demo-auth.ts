// Demo sign-in gate. NOT real security: in demo mode the credentials are public and prefilled on /login so judges can
// click straight through. It exists so the demo has a real "log in" moment and a signed session, nothing more.
//
// Env (all optional):
//   DEMO_EMAIL / DEMO_PASSWORD  override the seeded credentials (REQUIRED when DATA_SOURCE is live/upload)
//   SESSION_SECRET              HMAC key for the session cookie (REQUIRED when DATA_SOURCE is live/upload)
//   REQUIRE_LOGIN=false         turn the gate off entirely
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "recoup_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 12;

const SEED_EMAIL = "demo@recoup.app";
const SEED_PASSWORD = "recoup-demo";
const DEV_SECRET = "recoup-demo-session-secret";

/** Demo mode = fixture data. Live/upload data never sits behind public credentials. */
export function isDemoMode(): boolean {
  return process.env.DATA_SOURCE !== "live" && process.env.DATA_SOURCE !== "upload";
}

export function loginRequired(): boolean {
  return process.env.REQUIRE_LOGIN !== "false";
}

export type Credentials = { email: string; password: string };

/** The credentials that unlock the app, or null when sign-in is not configured (live/upload without env). */
export function configuredCredentials(): Credentials | null {
  const email = process.env.DEMO_EMAIL?.trim();
  const password = process.env.DEMO_PASSWORD;
  if (email && password) return { email, password };
  return isDemoMode() ? { email: SEED_EMAIL, password: SEED_PASSWORD } : null;
}

/** What to prefill on /login. Only ever non-null in demo mode. */
export function prefillCredentials(): Credentials | null {
  return isDemoMode() ? configuredCredentials() : null;
}

function secret(): string | null {
  return process.env.SESSION_SECRET || (isDemoMode() ? DEV_SECRET : null);
}

function sign(payload: string, key: string): string {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export function checkCredentials(email: string, password: string): boolean {
  const expected = configuredCredentials();
  if (!expected) return false;
  // Hash first so the comparison is constant-time regardless of input length.
  const emailOk = timingSafeEqual(digest(email.trim().toLowerCase()), digest(expected.email.toLowerCase()));
  const passwordOk = timingSafeEqual(digest(password), digest(expected.password));
  return emailOk && passwordOk;
}

export function createSession(email: string, now = Date.now()): string | null {
  const key = secret();
  if (!key) return null;
  const payload = Buffer.from(JSON.stringify({ e: email, x: Math.floor(now / 1000) + SESSION_TTL_SECONDS })).toString(
    "base64url",
  );
  return `${payload}.${sign(payload, key)}`;
}

export function verifySession(token: string | undefined, now = Date.now()): { email: string } | null {
  const key = secret();
  if (!token || !key) return null;
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;
  const expected = Buffer.from(sign(payload, key));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { e?: unknown; x?: unknown };
    if (typeof data.e !== "string" || typeof data.x !== "number") return null;
    if (data.x * 1000 < now) return null;
    return { email: data.e };
  } catch {
    return null;
  }
}

/** Only same-site relative paths are allowed as a post-login destination (no open redirects, no loops to /login). */
export function safeNext(raw: string | null | undefined): string | undefined {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return undefined;
  if (raw === "/login" || raw.startsWith("/login?") || raw.startsWith("/login/")) return undefined;
  return raw;
}
