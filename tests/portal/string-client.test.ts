// StringClient: REST calls, session/handoff bodies, error mapping, credential hygiene. No network: fetch is injected.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API_KEY,
  EXPECTED_SESSION_OPTIONS,
  SECRET_CDP,
  SECRET_HANDOFF,
  STRING_BASE,
  expectNoSecrets,
  fakeStringApi,
  loadSession,
  loadString,
  pdfBytes,
  problem,
  stubPortalEnv,
  type CodedError,
  type FakeStringOptions,
} from "./helpers";

beforeEach(() => {
  stubPortalEnv();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function client(opts: FakeStringOptions = {}) {
  const api = fakeStringApi(opts);
  const { StringClient } = await loadString();
  return { api, c: new StringClient({ apiKey: API_KEY, fetch: api.fetch }) };
}

async function caught(p: Promise<unknown>): Promise<CodedError> {
  try {
    await p;
  } catch (err) {
    return err as CodedError;
  }
  throw new Error("expected the call to reject");
}

describe("session options", () => {
  it("SESSION_OPTIONS is exactly takeover on, no recording, no solving, 13m timeout, 8m idle; no keepAlive", async () => {
    const { SESSION_OPTIONS, HANDOFF_TIMEOUT, JOB_DEADLINE_MS } = await loadSession();
    expect(SESSION_OPTIONS).toEqual(EXPECTED_SESSION_OPTIONS);
    expect("keepAlive" in SESSION_OPTIONS).toBe(false);
    expect(typeof SESSION_OPTIONS.timeout).toBe("string");
    expect(typeof SESSION_OPTIONS.idle).toBe("string");
    expect(HANDOFF_TIMEOUT).toBe("8m");
    expect(JOB_DEADLINE_MS).toBe(12 * 60_000);
  });
});

describe("StringClient requests", () => {
  it("createSession POSTs /v1/sessions with Bearer auth and the exact options body", async () => {
    const { api, c } = await client();
    const { SESSION_OPTIONS } = await loadSession();
    const res = await c.createSession(SESSION_OPTIONS);
    expect(api.calls).toHaveLength(1);
    const call = api.calls[0];
    expect(call.method).toBe("POST");
    expect(call.url).toBe(`${STRING_BASE}/v1/sessions`);
    expect(call.headers.get("authorization")).toBe(`Bearer ${API_KEY}`);
    expect(call.headers.get("content-type")).toMatch(/^application\/json/);
    const body = JSON.parse(call.body ?? "null");
    expect(body).toEqual(EXPECTED_SESSION_OPTIONS);
    expect("keepAlive" in body).toBe(false);
    expect(typeof body.timeout).toBe("string");
    expect(typeof body.idle).toBe("string");
    // only id and cdpUrl come back: the watchUrl is dropped
    expect(res).toEqual({ id: "sess-1", cdpUrl: SECRET_CDP });
    expect(JSON.stringify(res)).not.toContain("SECRET-WATCH");
  });

  it("honours a baseUrl override", async () => {
    const api = fakeStringApi();
    const seen: string[] = [];
    const { StringClient } = await loadString();
    const c = new StringClient({
      apiKey: API_KEY,
      baseUrl: "https://browser.usestring.ai",
      fetch: (async (i: RequestInfo | URL, init?: RequestInit) => {
        seen.push(i instanceof Request ? i.url : String(i));
        return api.fetch(i, init);
      }) as typeof fetch,
    });
    await c.endSession("sess-1");
    expect(seen).toEqual([`${STRING_BASE}/v1/sessions/sess-1`]);
  });

  it("endSession DELETEs /v1/sessions/{id}", async () => {
    const { api, c } = await client();
    await c.endSession("sess-1");
    expect(api.calls[0]).toMatchObject({ op: "endSession", method: "DELETE", url: `${STRING_BASE}/v1/sessions/sess-1` });
    expect(api.calls[0].headers.get("authorization")).toBe(`Bearer ${API_KEY}`);
  });

  it.each([404, 409, 410])("endSession treats %i as already ended", async (status) => {
    const { c } = await client({ fail: { endSession: { status, code: status === 410 ? "session_ended" : `e${status}` } } });
    await expect(c.endSession("sess-1")).resolves.toBeUndefined();
  });

  it("endSession throws on other errors", async () => {
    const { c } = await client({ fail: { endSession: { status: 500, code: "internal" } } });
    await expect(c.endSession("sess-1")).rejects.toBeInstanceOf(Error);
  });

  it("createHandoff sends an Idempotency-Key and {message, timeout: '8m'}; returns {id, state} without the url", async () => {
    const { api, c } = await client();
    const res = await c.createHandoff("sess-1", { message: "Sign in to your portal", timeout: "8m" }, "portal-job-1");
    const call = api.calls[0];
    expect(call.method).toBe("POST");
    expect(call.url).toBe(`${STRING_BASE}/v1/sessions/sess-1/handoffs`);
    expect(call.headers.get("idempotency-key")).toBe("portal-job-1");
    expect(call.headers.get("authorization")).toBe(`Bearer ${API_KEY}`);
    expect(JSON.parse(call.body ?? "null")).toEqual({ message: "Sign in to your portal", timeout: "8m" });
    expect(res).toEqual({ id: "ho-1", state: "pending" });
    expect(JSON.stringify(res)).not.toContain("SECRET-HANDOFF");
  });

  it("getHandoff GETs the handoff and returns its state and live url", async () => {
    const { api, c } = await client({ handoffStates: ["claimed"] });
    const res = await c.getHandoff("sess-1", "ho-1");
    expect(api.calls[0]).toMatchObject({ method: "GET", url: `${STRING_BASE}/v1/sessions/sess-1/handoffs/ho-1` });
    expect(res).toMatchObject({ id: "ho-1", state: "claimed", url: SECRET_HANDOFF });
  });

  it("completeHandoff POSTs .../complete with {}; cancelHandoff POSTs .../cancel with no body", async () => {
    const { api, c } = await client();
    await c.completeHandoff("sess-1", "ho-1");
    await c.cancelHandoff("sess-1", "ho-1");
    expect(api.calls[0]).toMatchObject({ method: "POST", url: `${STRING_BASE}/v1/sessions/sess-1/handoffs/ho-1/complete` });
    expect(JSON.parse(api.calls[0].body ?? "null")).toEqual({});
    expect(api.calls[1]).toMatchObject({ method: "POST", url: `${STRING_BASE}/v1/sessions/sess-1/handoffs/ho-1/cancel` });
    expect(api.calls[1].body ?? "").toBe("");
  });

  it.each(["completeHandoff", "cancelHandoff"] as const)("%s swallows 409 handoff_ended", async (op) => {
    const { c } = await client({ fail: { [op]: { status: 409, code: "handoff_ended" } } });
    await c[op]("sess-1", "ho-1"); // must not reject
  });

  it("cancelHandoff still throws other errors", async () => {
    const { c } = await client({ fail: { cancelHandoff: { status: 410, code: "session_ended" } } });
    expect((await caught(c.cancelHandoff("sess-1", "ho-1"))).code).toBe("session_ended");
  });

  it("listFiles returns the files array", async () => {
    const { api, c } = await client();
    api.markDownloaded();
    const files = await c.listFiles("sess-1");
    expect(api.calls[0]).toMatchObject({ method: "GET", url: `${STRING_BASE}/v1/sessions/sess-1/files` });
    expect(files).toEqual([expect.objectContaining({ state: "completed", path: "downloads/guid-1", guid: "guid-1" })]);
  });

  it("fetchFile GETs ?path=<encoded path> and returns bytes and content type", async () => {
    const pdf = pdfBytes(300);
    const { api, c } = await client({ pdf });
    const res = await c.fetchFile("sess-1", "downloads/guid-1");
    const u = new URL(api.calls[0].url);
    expect(u.origin + u.pathname).toBe(`${STRING_BASE}/v1/sessions/sess-1/files`);
    expect(u.searchParams.get("path")).toBe("downloads/guid-1");
    expect(api.calls[0].url).toContain("path=downloads%2Fguid-1");
    expect(res.bytes).toBeInstanceOf(Uint8Array);
    expect(Array.from(res.bytes)).toEqual(Array.from(pdf));
    expect(res.contentType).toMatch(/^application\/pdf/);
  });

  it("fetchFile 409 file_in_progress throws a StringError with retryAfterMs", async () => {
    const { c } = await client({ fail: { fetchFile: { status: 409, code: "file_in_progress", retryAfterMs: 1500 } } });
    const { StringError } = await loadString();
    const err = await caught(c.fetchFile("sess-1", "downloads/guid-1"));
    expect(err).toBeInstanceOf(StringError);
    expect(err.code).toBe("file_in_progress");
    expect(err.retryAfterMs).toBe(1500);
  });

  it("deleteAllFiles DELETEs ?all=true", async () => {
    const { api, c } = await client();
    await c.deleteAllFiles("sess-1");
    const u = new URL(api.calls[0].url);
    expect(api.calls[0].method).toBe("DELETE");
    expect(u.origin + u.pathname).toBe(`${STRING_BASE}/v1/sessions/sess-1/files`);
    expect(u.searchParams.get("all")).toBe("true");
  });

  it("deleteAllFiles retries on 503 (3 attempts total)", { timeout: 20_000 }, async () => {
    const { api, c } = await client({ fail: { deleteAllFiles: { status: 503, code: "unavailable", times: 2 } } });
    await c.deleteAllFiles("sess-1");
    expect(api.callsOf("deleteAllFiles")).toHaveLength(3);
  });

  it("deleteAllFiles gives up after 3 attempts", { timeout: 20_000 }, async () => {
    const { api, c } = await client({ fail: { deleteAllFiles: { status: 503, code: "unavailable" } } });
    await expect(c.deleteAllFiles("sess-1")).rejects.toBeInstanceOf(Error);
    expect(api.callsOf("deleteAllFiles")).toHaveLength(3);
  });
});

describe("StringClient error mapping", () => {
  it.each([
    [429, "concurrency_limit"],
    [429, "rate_limited"],
    [402, "credits_exhausted"],
    [410, "session_ended"],
    [409, "handoff_open"],
    [409, "takeover_in_progress"],
  ])("%i %s -> StringError with that code; message is the code only", async (status, code) => {
    const { c } = await client({ fail: { createHandoff: { status, code } } });
    const { StringError } = await loadString();
    const err = await caught(c.createHandoff("sess-1", { message: "m", timeout: "8m" }, "k"));
    expect(err).toBeInstanceOf(StringError);
    expect(err.code).toBe(code);
    expect(err.status).toBe(status);
    expect(err.message).toBe(code);
    expectNoSecrets(`${err.message}\n${err.stack ?? ""}\n${JSON.stringify(err)}`, "StringError");
  });

  it("rate_limited reads the Retry-After header (seconds) into retryAfterMs", async () => {
    const { c } = await client({ fail: { createSession: { status: 429, code: "rate_limited", retryAfter: "7" } } });
    const err = await caught(c.createSession({}));
    expect(err.code).toBe("rate_limited");
    expect(err.retryAfterMs).toBe(7000);
  });

  it("a retryAfterMs in the problem body wins over Retry-After", async () => {
    const { c } = await client({ fail: { createSession: { status: 429, code: "rate_limited", retryAfter: "9", retryAfterMs: 2500 } } });
    expect((await caught(c.createSession({}))).retryAfterMs).toBe(2500);
  });

  it("a non-JSON error body falls back to string_http_<status>", async () => {
    const { c } = await client({ fail: { createSession: { status: 502, raw: `<html>bad gateway ${SECRET_CDP}</html>` } } });
    const err = await caught(c.createSession({}));
    expect(err.code).toBe("string_http_502");
    expect(err.status).toBe(502);
    expect(err.message).toBe("string_http_502");
    expectNoSecrets(`${err.message}\n${err.stack ?? ""}`, "StringError");
  });

  it("a problem body without a code falls back to string_http_<status>", async () => {
    const { StringClient } = await loadString();
    const c = new StringClient({
      apiKey: API_KEY,
      fetch: (async () => new Response(JSON.stringify({ status: 500, detail: SECRET_CDP }), { status: 500 })) as typeof fetch,
    });
    expect((await caught(c.endSession("sess-1"))).code).toBe("string_http_500");
  });

  it("problem() helper sanity: the fake really embeds sentinels in detail", async () => {
    const text = await problem(429, "rate_limited").text();
    expect(text).toContain("SECRET-CDP-xyz");
  });
});
