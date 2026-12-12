import { createHash } from "node:crypto";
import { BadRequest, HttpError } from "@/lib/errors";
import { apiError, handle, ok } from "@/lib/http";
import { INGEST_MAX_BYTES, verifyIngest } from "@/lib/platform/ingest";
import { HousingSnapshotSchema, IngestResponseSchema } from "@/lib/schemas";
import { getStore } from "@/lib/store";

const USER_RE = /^[a-zA-Z0-9_-]{1,64}$/;

const VERDICT_ERRORS = {
  missing: ["signature_missing", "Missing x-recoup-timestamp or x-recoup-signature header"],
  invalid: ["invalid_signature", "Signature does not match"],
  stale: ["stale_timestamp", "Timestamp is outside the accepted window"],
} as const;

// POST /api/snapshot/ingest: the local bilt:sync bridge posts a signed HousingSnapshot. Never logs the body, headers or secret.
export const POST = handle(async (req: Request) => {
  const tooLarge = () => apiError(413, "payload_too_large", `Body exceeds ${INGEST_MAX_BYTES} bytes`);
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > INGEST_MAX_BYTES) return tooLarge();

  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > INGEST_MAX_BYTES) return tooLarge();

  const secret = process.env.INGEST_SECRET;
  if (!secret || !secret.trim()) return apiError(503, "ingest_not_configured", "Snapshot ingest is not configured");

  const verdict = verifyIngest(raw, req.headers, secret);
  if (verdict !== "ok") {
    const [code, message] = VERDICT_ERRORS[verdict];
    throw new HttpError(401, code, message);
  }

  const user = req.headers.get("x-recoup-user") ?? "demo";
  if (!USER_RE.test(user)) throw new BadRequest("invalid_user", "x-recoup-user must match ^[a-zA-Z0-9_-]{1,64}$");

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new BadRequest("invalid_json", "Request body must be valid JSON");
  }
  const snapshot = HousingSnapshotSchema.parse(body);

  // Replay guard: x-recoup-user is not signed, so a captured request could be replayed (even under another user)
  // within the timestamp window. Remember every verified signature. No TTL: entries are tiny, and a timestamp
  // older than INGEST_MAX_AGE_SECONDS can never verify again anyway.
  const store = getStore();
  const seenKey = "ingest-seen/" + createHash("sha256").update(req.headers.get("x-recoup-signature") ?? "").digest("hex");
  if (await store.get(seenKey)) throw new HttpError(409, "replayed", "This signed request was already ingested");
  await store.set(seenKey, { at: Math.floor(Date.now() / 1000) });

  await store.set(`snapshot/${user}`, snapshot);
  return ok(IngestResponseSchema, { ok: true, stored: true });
});
