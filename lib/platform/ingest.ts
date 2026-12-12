// lib/platform/ingest.ts (Lane 2, node N2). Signed snapshot ingest: the local bilt:sync bridge signs, /api/snapshot/ingest verifies.
// Protocol: headers x-recoup-timestamp (unix seconds), x-recoup-signature ("v1=" + hex HMAC-SHA256(secret, `${timestamp}.${rawBody}`)),
// optional x-recoup-user (default "demo"). Timestamps up to 300 s old and 60 s in the future are accepted.
// Pure Node (node:crypto only): scripts/bilt-sync.ts imports signIngest, so no Next imports here.
import { createHmac, timingSafeEqual } from "node:crypto";

export const INGEST_MAX_AGE_SECONDS = 300;
export const INGEST_MAX_SKEW_FUTURE_SECONDS = 60;
export const INGEST_MAX_BYTES = 2 * 1024 * 1024;

export type IngestVerdict = "ok" | "missing" | "invalid" | "stale";

/** "v1=" + hex(HMAC-SHA256(secret, `${timestamp}.${rawBody}`)). Lane 3's scripts/bilt-sync.ts imports this. */
export function signIngest(rawBody: string, secret: string, timestamp: number): string {
  return "v1=" + createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

/** Constant-time check of the raw body's signature and timestamp window. Never logs the body or the secret. */
export function verifyIngest(
  rawBody: string,
  headers: Headers,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): IngestVerdict {
  // An empty secret would let anyone compute a valid signature: never accept.
  if (!secret || !secret.trim()) return "invalid";
  const tsHeader = headers.get("x-recoup-timestamp");
  const sigHeader = headers.get("x-recoup-signature");
  if (!tsHeader || !sigHeader) return "missing";
  if (!/^\d{1,15}$/.test(tsHeader.trim())) return "invalid";
  const timestamp = Number(tsHeader.trim());

  const expected = Buffer.from(signIngest(rawBody, secret, timestamp), "utf8");
  const given = Buffer.from(sigHeader.trim(), "utf8");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "invalid";

  const age = nowSeconds - timestamp;
  if (age > INGEST_MAX_AGE_SECONDS || -age > INGEST_MAX_SKEW_FUTURE_SECONDS) return "stale";
  return "ok";
}
