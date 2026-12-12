// lib/platform/ingest.ts (Lane 2, node N2). Signed snapshot ingest: the local bilt:sync bridge signs, /api/snapshot/ingest verifies.
// Protocol: headers x-recoup-timestamp (unix seconds), x-recoup-signature ("v1=" + hex HMAC-SHA256(secret, `${timestamp}.${rawBody}`)),
// optional x-recoup-user (default "demo"). Timestamps up to 300 s old and 60 s in the future are accepted.
import { NotImplemented } from "../errors";

export const INGEST_MAX_AGE_SECONDS = 300;
export const INGEST_MAX_SKEW_FUTURE_SECONDS = 60;
export const INGEST_MAX_BYTES = 2 * 1024 * 1024;

export type IngestVerdict = "ok" | "missing" | "invalid" | "stale";

/** "v1=" + hex(HMAC-SHA256(secret, `${timestamp}.${rawBody}`)). Lane 3's scripts/bilt-sync.ts imports this. */
export function signIngest(_rawBody: string, _secret: string, _timestamp: number): string {
  throw new NotImplemented(2, "signIngest (node N2)");
}

/** Constant-time check of the raw body's signature and timestamp window. Never logs the body or the secret. */
export function verifyIngest(
  _rawBody: string,
  _headers: Headers,
  _secret: string,
  _nowSeconds?: number,
): IngestVerdict {
  throw new NotImplemented(2, "verifyIngest (node N2)");
}
