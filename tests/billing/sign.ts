// Test-only Standard Webhooks signer that reproduces how unwrapWebhook derives its key:
// it base64-encodes the literal UTF-8 bytes of the whole ws_ secret, which standardwebhooks decodes back,
// so the effective HMAC-SHA256 key is the raw secret bytes. Signed content: `${id}.${ts}.${body}`.
import { createHmac } from "node:crypto";

export function signature(secret: string, id: string, ts: number, body: string): string {
  const mac = createHmac("sha256", Buffer.from(secret, "utf8")).update(`${id}.${ts}.${body}`).digest("base64");
  return `v1,${mac}`;
}

export function signedHeaders(secret: string, id: string, body: string, ts = Math.floor(Date.now() / 1000)) {
  return {
    "content-type": "application/json",
    "webhook-id": id,
    "webhook-timestamp": String(ts),
    "webhook-signature": signature(secret, id, ts, body),
  };
}
