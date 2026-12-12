// Node N2: signed snapshot ingest (lib/platform/ingest.ts + POST /api/snapshot/ingest).
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../app/api/snapshot/ingest/route";
import { loadFixture } from "../../lib/fixtures";
import { INGEST_MAX_BYTES, signIngest, verifyIngest } from "../../lib/platform/ingest";
import { getStore } from "../../lib/store";

const SECRET = "test-secret-not-real";
const NOW = 1_800_000_000;
const now = () => Math.floor(Date.now() / 1000);
// Distinct recent timestamps, so successful ingests in different tests never share a signature (replay guard).
// Anchor the clock once: `now() - ++tick` collides when the wall clock advances 1 s between two calls (T-1, then (T+1)-2).
let tick = 0;
const BASE = now();
const fresh = () => BASE - ++tick;

const signedHeaders = (body: string, secret = SECRET, ts = NOW, extra: Record<string, string> = {}) =>
  new Headers({ "x-recoup-timestamp": String(ts), "x-recoup-signature": signIngest(body, secret, ts), ...extra });

const post = (body: string, headers: HeadersInit = {}) =>
  POST(new Request("http://test/api/snapshot/ingest", { method: "POST", headers, body }));

const read = async (res: Response) => ({ status: res.status, json: await res.json() });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("signIngest / verifyIngest", () => {
  const body = JSON.stringify({ hello: "world" });

  it("signs as v1=<64 hex chars>", () => {
    expect(signIngest(body, SECRET, NOW)).toMatch(/^v1=[0-9a-f]{64}$/);
  });

  it("round-trips", () => {
    expect(verifyIngest(body, signedHeaders(body), SECRET, NOW)).toBe("ok");
  });

  it("rejects a tampered body", () => {
    expect(verifyIngest(body + " ", signedHeaders(body), SECRET, NOW)).toBe("invalid");
  });

  it("rejects the wrong secret", () => {
    expect(verifyIngest(body, signedHeaders(body, "other-secret"), SECRET, NOW)).toBe("invalid");
  });

  it("rejects a signature of the wrong length without throwing", () => {
    const h = new Headers({ "x-recoup-timestamp": String(NOW), "x-recoup-signature": "v1=abc" });
    expect(verifyIngest(body, h, SECRET, NOW)).toBe("invalid");
  });

  it("rejects a non-numeric timestamp", () => {
    const h = new Headers({ "x-recoup-timestamp": "soon", "x-recoup-signature": signIngest(body, SECRET, NOW) });
    expect(verifyIngest(body, h, SECRET, NOW)).toBe("invalid");
  });

  it("reports missing headers", () => {
    expect(verifyIngest(body, new Headers(), SECRET, NOW)).toBe("missing");
    expect(verifyIngest(body, new Headers({ "x-recoup-timestamp": String(NOW) }), SECRET, NOW)).toBe("missing");
    expect(verifyIngest(body, new Headers({ "x-recoup-signature": "v1=00" }), SECRET, NOW)).toBe("missing");
  });

  it("never accepts with an empty or whitespace-only secret", () => {
    expect(verifyIngest(body, signedHeaders(body, ""), "", NOW)).toBe("invalid");
    expect(verifyIngest(body, signedHeaders(body, "   "), "   ", NOW)).toBe("invalid");
  });

  it("enforces the timestamp window", () => {
    expect(verifyIngest(body, signedHeaders(body, SECRET, NOW - 301), SECRET, NOW)).toBe("stale");
    expect(verifyIngest(body, signedHeaders(body, SECRET, NOW + 61), SECRET, NOW)).toBe("stale");
    expect(verifyIngest(body, signedHeaders(body, SECRET, NOW - 299), SECRET, NOW)).toBe("ok");
    expect(verifyIngest(body, signedHeaders(body, SECRET, NOW + 59), SECRET, NOW)).toBe("ok");
  });
});

describe("POST /api/snapshot/ingest", () => {
  const snapshot = loadFixture("demo.snapshot");
  const raw = JSON.stringify(snapshot);

  it("stores a signed, valid snapshot under snapshot/demo", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    await getStore().delete("snapshot/demo");
    const res = await read(await post(raw, signedHeaders(raw, SECRET, fresh())));
    expect(res).toEqual({ status: 200, json: { ok: true, stored: true } });
    expect(await getStore().get("snapshot/demo")).toEqual(snapshot);
  });

  it("honors x-recoup-user", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    const res = await post(raw, signedHeaders(raw, SECRET, fresh(), { "x-recoup-user": "user_42-a" }));
    expect(res.status).toBe(200);
    expect(await getStore().get("snapshot/user_42-a")).toEqual(snapshot);
  });

  it("409s an identical replay and leaves the snapshot unchanged", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    await getStore().delete("snapshot/replay-a");
    const headers = signedHeaders(raw, SECRET, fresh(), { "x-recoup-user": "replay-a" });
    expect((await post(raw, headers)).status).toBe(200);
    const before = await getStore().get("snapshot/replay-a");
    const res = await read(await post(raw, headers));
    expect(res).toEqual({ status: 409, json: expect.objectContaining({ code: "replayed" }) });
    expect(await getStore().get("snapshot/replay-a")).toEqual(before);
  });

  it("409s a replay under a different x-recoup-user and stores nothing for it", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    await getStore().delete("snapshot/replay-other");
    const ts = fresh();
    expect((await post(raw, signedHeaders(raw, SECRET, ts, { "x-recoup-user": "replay-b" }))).status).toBe(200);
    const res = await read(await post(raw, signedHeaders(raw, SECRET, ts, { "x-recoup-user": "replay-other" })));
    expect(res).toEqual({ status: 409, json: expect.objectContaining({ code: "replayed" }) });
    expect(await getStore().get("snapshot/replay-other")).toBeUndefined();
  });

  it("still stores a fresh signature (new timestamp) after a replay was rejected", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    const first = signedHeaders(raw, SECRET, fresh(), { "x-recoup-user": "replay-c" });
    expect((await post(raw, first)).status).toBe(200);
    expect((await post(raw, first)).status).toBe(409);
    await getStore().delete("snapshot/replay-c");
    const res = await read(await post(raw, signedHeaders(raw, SECRET, fresh(), { "x-recoup-user": "replay-c" })));
    expect(res).toEqual({ status: 200, json: { ok: true, stored: true } });
    expect(await getStore().get("snapshot/replay-c")).toEqual(snapshot);
  });

  it("rejects an invalid x-recoup-user", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    const res = await read(await post(raw, signedHeaders(raw, SECRET, now(), { "x-recoup-user": "../etc" })));
    expect(res.status).toBe(400);
    expect(res.json.code).toBe("invalid_user");
  });

  it("401s an unsigned request", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    const res = await read(await post(raw));
    expect(res).toEqual({ status: 401, json: expect.objectContaining({ code: "signature_missing" }) });
  });

  it("401s a forged signature", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    const res = await read(await post(raw, signedHeaders(raw, "attacker-secret", now())));
    expect(res).toEqual({ status: 401, json: expect.objectContaining({ code: "invalid_signature" }) });
  });

  it("401s a stale timestamp", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    const res = await read(await post(raw, signedHeaders(raw, SECRET, now() - 301)));
    expect(res).toEqual({ status: 401, json: expect.objectContaining({ code: "stale_timestamp" }) });
  });

  it("413s a body over 2 MB", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    const big = "x".repeat(INGEST_MAX_BYTES + 1);
    const res = await read(await post(big, signedHeaders(big, SECRET, now())));
    expect(res).toEqual({ status: 413, json: expect.objectContaining({ code: "payload_too_large" }) });
  });

  it("503s when INGEST_SECRET is not configured", async () => {
    vi.stubEnv("INGEST_SECRET", "");
    const res = await read(await post(raw, signedHeaders(raw, SECRET, now())));
    expect(res).toEqual({ status: 503, json: expect.objectContaining({ code: "ingest_not_configured" }) });
  });

  it("503s when INGEST_SECRET is whitespace-only", async () => {
    vi.stubEnv("INGEST_SECRET", "   ");
    const res = await read(await post(raw, signedHeaders(raw, "   ", now())));
    expect(res).toEqual({ status: 503, json: expect.objectContaining({ code: "ingest_not_configured" }) });
  });

  it("400s a signed but invalid snapshot", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    const bad = JSON.stringify({ not: "a snapshot" });
    const res = await read(await post(bad, signedHeaders(bad, SECRET, now())));
    expect(res).toEqual({ status: 400, json: expect.objectContaining({ code: "invalid_request" }) });
  });

  it("400s signed malformed JSON", async () => {
    vi.stubEnv("INGEST_SECRET", SECRET);
    const bad = "{not json";
    const res = await read(await post(bad, signedHeaders(bad, SECRET, now())));
    expect(res).toEqual({ status: 400, json: expect.objectContaining({ code: "invalid_json" }) });
  });
});
