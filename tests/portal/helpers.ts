// Shared helpers for tests/portal/** (portal-fetch, docs/lane2-portal-spec.md). Not a test file itself.
// Every portal module is imported lazily through a variable path so `pnpm typecheck` stays green before the
// implementation exists; the local types below mirror the spec's interface contract.
import { createHash } from "node:crypto";
import { expect, vi } from "vitest";
import { getStore } from "../../lib/store";

// ---------------------------------------------------------------------------------------------------------------
// Sentinel credentials. None of these may ever reach the store, the console, an error message or a response
// (except handoffUrl in the status response while the handoff is open).
export const SECRET_CDP = "https://iad.browser.usestring.ai/SECRET-CDP-xyz";
export const SECRET_HANDOFF = "https://browser.usestring.ai/handoff/SECRET-HANDOFF-xyz";
export const SECRET_WATCH = "SECRET-WATCH-xyz";
export const WATCH_URL = `https://browser.usestring.ai/watch/${SECRET_WATCH}`;
export const SECRET_COOKIE = "recoup_demo_portal=1";
export const SENTINELS = ["SECRET-CDP-xyz", "SECRET-HANDOFF-xyz", SECRET_WATCH, SECRET_COOKIE, "test-key"];

export const SITE = "https://recoup.test";
export const PORTAL_LOGIN = `${SITE}/api/demo-portal/login`;
export const PORTAL_INVOICES = `${SITE}/api/demo-portal/invoices`;
export const STRING_BASE = "https://browser.usestring.ai";
export const API_KEY = "test-key";

export const MANUAL_MESSAGE = "We couldn't fetch your invoice from the portal. Please upload it manually.";
export const LEASE_FIRST_MESSAGE = "Upload your lease first, then try again, or upload your invoice manually.";

export const EXPECTED_SESSION_OPTIONS = {
  takeover: true,
  record: false,
  recordWindow: false,
  solve: "off",
  timeout: "13m",
  idle: "8m",
};

// ---------------------------------------------------------------------------------------------------------------
// Local types for the modules under test (spec: docs/lane2-portal-spec.md).
export type HandoffState = "pending" | "claimed" | "completed" | "failed" | "canceled" | "expired";
export type StringFile = { state: string; path: string; size?: number; sha256?: string; guid?: string; suggestedFilename?: string };

export type PortalJob = {
  id: string;
  origin: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  sessionId?: string;
  handoffId?: string;
  uploadId?: string;
  fileName?: string;
  sha256?: string;
  draftId?: string;
  findingIds?: string[];
  outcome?: string;
  extractionSource?: string;
  errorCode?: string;
  message?: string;
};

export interface StringClientLike {
  createSession(body: unknown): Promise<{ id: string; cdpUrl: string }>;
  endSession(id: string): Promise<void>;
  createHandoff(sessionId: string, body: { message: string; timeout: string }, idempotencyKey: string): Promise<{ id: string; state: string }>;
  getHandoff(sessionId: string, handoffId: string): Promise<{ id: string; state: string; url?: string }>;
  completeHandoff(sessionId: string, handoffId: string): Promise<unknown>;
  cancelHandoff(sessionId: string, handoffId: string): Promise<unknown>;
  listFiles(sessionId: string): Promise<StringFile[]>;
  fetchFile(sessionId: string, path: string): Promise<{ bytes: Uint8Array; contentType: string }>;
  deleteAllFiles(sessionId: string): Promise<void>;
}

export type CodedError = Error & { code: string; status?: number; retryAfterMs?: number };

export type StringMod = {
  StringClient: new (o: { apiKey: string; baseUrl?: string; fetch?: typeof fetch }) => StringClientLike;
  StringError: abstract new (...args: never[]) => CodedError;
  getStringClient(): StringClientLike;
};
export type ErrorsMod = { PortalError: new (code: string) => CodedError; PORTAL_ERROR_CODES: readonly string[] };
export type AllowlistMod = {
  allowedPortalHost(requestHost?: string): string | undefined;
  assertAllowedPortalUrl(raw: string, allowed?: string | undefined): URL;
  defaultPortalUrl(host?: string | undefined): string;
};
export type SessionMod = { SESSION_OPTIONS: Record<string, unknown>; HANDOFF_TIMEOUT: string; JOB_DEADLINE_MS: number };
export type JobMod = {
  createJob(): Promise<PortalJob>;
  getJob(id: string): Promise<PortalJob | undefined>;
  updateJob(id: string, patch: Partial<PortalJob>): Promise<unknown>;
  activeJob(): Promise<PortalJob | undefined>;
  claimJob(id: string): Promise<boolean>;
};
export type DownloadMod = {
  validatePortalPdf(i: { bytes: Uint8Array; contentType: string; fileName: string; expectedSha256?: string }): { sha256: string };
  waitForDownloadedFile(
    client: Pick<StringClientLike, "listFiles">,
    sessionId: string,
    o: { suggestedFilename: string; knownGuids: Set<string>; sleep: (ms: number) => Promise<void>; deadline: number },
  ): Promise<StringFile>;
};
export type AuditOutcome = { outcome: "drafted"; draftId: string; findingIds: string[] } | { outcome: "nothing_found" };
export type PipelineMod = {
  ingestPortalPdf(i: { bytes: Uint8Array; fileName: string }): Promise<{ uploadId: string; extractionSource: "pdf" | "fixture" }>;
  auditAndDraft(): Promise<AuditOutcome>;
};
export type RunDeps = {
  client?: StringClientLike;
  connect?: (cdpUrl: string) => Promise<unknown>;
  ingest?: (i: { bytes: Uint8Array; fileName: string }) => Promise<{ uploadId: string; extractionSource: "pdf" | "fixture" }>;
  auditAndDraft?: () => Promise<AuditOutcome>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  portalUrl?: string;
  host?: string;
};
export type RunMod = {
  runPortalJob(jobId: string, deps?: RunDeps): Promise<unknown>;
  CLAIM_ATTEMPTS?: number;
  CLAIM_RETRY_MS?: number;
};
export type NudgeMod = { runPortalNudge(now?: Date): Promise<{ nudged: boolean; period?: string; emailed: boolean }> };
export type RouteCtx = { params: Promise<{ id: string }> };

// Lazy loaders (paths are relative to this file, which sits next to the tests).
const lazy = async <T>(path: string): Promise<T> => (await import(/* @vite-ignore */ path)) as T;
export const loadErrors = () => lazy<ErrorsMod>("../../lib/portal/errors");
export const loadAllowlist = () => lazy<AllowlistMod>("../../lib/portal/allowlist");
export const loadString = () => lazy<StringMod>("../../lib/portal/string-client");
export const loadSession = () => lazy<SessionMod>("../../lib/portal/session");
export const loadJob = () => lazy<JobMod>("../../lib/portal/job");
export const loadDownload = () => lazy<DownloadMod>("../../lib/portal/download");
export const loadPipeline = () => lazy<PipelineMod>("../../lib/portal/pipeline");
export const loadRun = () => lazy<RunMod>("../../lib/portal/run");
export const loadNudge = () => lazy<NudgeMod>("../../lib/portal/nudge");
export const loadDemoPdf = () => lazy<{ buildDemoInvoicePdf(): Uint8Array }>("../../lib/portal/demo-pdf");
export const loadRoute = <T>(path: string) => lazy<T>(path);

// ---------------------------------------------------------------------------------------------------------------
// Bytes.
const PDF_HEAD = "%PDF-1.4\n";
export function pdfBytes(size = 256): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.fill(0x20);
  bytes.set(new TextEncoder().encode(PDF_HEAD));
  bytes.set(new TextEncoder().encode("%%EOF\n"), size - 6);
  return bytes;
}
export const sha256Hex = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

// ---------------------------------------------------------------------------------------------------------------
// Store and console scanning.
export async function clearStore(): Promise<void> {
  const store = getStore();
  for (const key of await store.list("")) await store.delete(key);
}

/** Every key, every JSON value and every binary value in the store, as one string. */
export async function storeDump(): Promise<string> {
  const store = getStore();
  const parts: string[] = [];
  for (const key of await store.list("")) {
    parts.push(key);
    const value = await store.get<unknown>(key);
    if (value !== undefined) parts.push(JSON.stringify(value));
    const bytes = await store.getBytes(key);
    if (bytes) parts.push(Buffer.from(bytes).toString("latin1"));
  }
  return parts.join("\n");
}

const render = (x: unknown): string => {
  if (typeof x === "string") return x;
  if (x instanceof Error) return `${x.name}: ${x.message}\n${x.stack ?? ""}\n${JSON.stringify(x)}`;
  try {
    return JSON.stringify(x) ?? String(x);
  } catch {
    return String(x);
  }
};

export function spyConsole() {
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const spies = methods.map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
  const errorSpy = spies[methods.indexOf("error")];
  return {
    /** Every console call, all methods, as text. */
    text: () => spies.flatMap((s) => s.mock.calls.map((c) => c.map(render).join(" "))).join("\n"),
    /** Each console.error call joined with spaces. */
    errorLines: () => errorSpy.mock.calls.map((c) => c.map(render).join(" ")),
  };
}

export function expectNoSecrets(text: string, label = "text"): void {
  for (const s of SENTINELS) expect(text, `${label} leaked ${s}`).not.toContain(s);
}

// ---------------------------------------------------------------------------------------------------------------
// Fake String Browser REST API (no network). Records every call in order; pushes `string.<op>` into `log`.
export type Op =
  | "createSession"
  | "endSession"
  | "createHandoff"
  | "getHandoff"
  | "completeHandoff"
  | "cancelHandoff"
  | "listFiles"
  | "fetchFile"
  | "deleteAllFiles"
  | "unknown";

export type FakeCall = { op: Op; method: string; url: string; headers: Headers; body: string | undefined };
export type FailSpec = { status: number; code?: string; retryAfter?: string; retryAfterMs?: number; times?: number; raw?: string };

export interface FakeStringOptions {
  /** Successive getHandoff states; the last one repeats. Default: pending, claimed, completed. */
  handoffStates?: HandoffState[];
  /** Include the url in getHandoff for every state (default: only pending/claimed). */
  urlAlways?: boolean;
  fail?: Partial<Record<Op, FailSpec>>;
  pdf?: Uint8Array;
  contentType?: string;
  downloadName?: string;
  /** Listing sha256: undefined = real sha of pdf, null = omitted, string = that value. */
  listingSha256?: string | null;
}

export function problem(status: number, code: string, extra: { retryAfter?: string; retryAfterMs?: number } = {}): Response {
  const body: Record<string, unknown> = {
    type: `https://docs.usestring.ai/errors/${code}`,
    title: code,
    status,
    code,
    detail: `upstream detail ${SECRET_CDP} ${SECRET_HANDOFF} ${WATCH_URL} ${SECRET_COOKIE}`,
    instance: SECRET_HANDOFF,
  };
  if (extra.retryAfterMs !== undefined) body.retryAfterMs = extra.retryAfterMs;
  const headers: Record<string, string> = { "content-type": "application/problem+json" };
  if (extra.retryAfter !== undefined) headers["retry-after"] = extra.retryAfter;
  return new Response(JSON.stringify(body), { status, headers });
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export async function readRequest(input: RequestInfo | URL, init?: RequestInit) {
  if (input instanceof Request) {
    const text = await input.clone().text();
    return { url: input.url, method: input.method.toUpperCase(), headers: new Headers(input.headers), body: text === "" ? undefined : text };
  }
  const url = input instanceof URL ? input.href : String(input);
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers);
  let body: string | undefined;
  if (typeof init?.body === "string") body = init.body;
  else if (init?.body instanceof Uint8Array) body = new TextDecoder().decode(init.body);
  else if (init?.body != null) body = await new Response(init.body).text();
  return { url, method, headers, body };
}

function classify(method: string, u: URL): Op {
  const p = u.pathname.replace(/\/+$/, "");
  if (p === "/v1/sessions" && method === "POST") return "createSession";
  if (/^\/v1\/sessions\/[^/]+$/.test(p) && method === "DELETE") return "endSession";
  if (/^\/v1\/sessions\/[^/]+\/handoffs$/.test(p) && method === "POST") return "createHandoff";
  if (/^\/v1\/sessions\/[^/]+\/handoffs\/[^/]+$/.test(p) && method === "GET") return "getHandoff";
  if (/^\/v1\/sessions\/[^/]+\/handoffs\/[^/]+\/complete$/.test(p) && method === "POST") return "completeHandoff";
  if (/^\/v1\/sessions\/[^/]+\/handoffs\/[^/]+\/cancel$/.test(p) && method === "POST") return "cancelHandoff";
  if (/^\/v1\/sessions\/[^/]+\/files$/.test(p) && method === "GET") return u.searchParams.has("path") ? "fetchFile" : "listFiles";
  if (/^\/v1\/sessions\/[^/]+\/files$/.test(p) && method === "DELETE") return "deleteAllFiles";
  return "unknown";
}

export function fakeStringApi(opts: FakeStringOptions = {}, log: string[] = []) {
  const calls: FakeCall[] = [];
  const failCounts = new Map<Op, number>();
  const states = opts.handoffStates ?? ["pending", "claimed", "completed"];
  const pdf = opts.pdf ?? pdfBytes();
  const downloadName = opts.downloadName ?? "invoice-2026-12.pdf";
  let handoffReads = 0;
  let downloaded = false;

  const fileEntry = (): StringFile => {
    const f: StringFile = { state: "completed", path: "downloads/guid-1", size: pdf.length, guid: "guid-1", suggestedFilename: downloadName };
    if (opts.listingSha256 === undefined) f.sha256 = sha256Hex(pdf);
    else if (opts.listingSha256 !== null) f.sha256 = opts.listingSha256;
    return f;
  };

  const handler = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = await readRequest(input, init);
    const u = new URL(req.url);
    const op = u.host === "browser.usestring.ai" ? classify(req.method, u) : "unknown";
    calls.push({ op, method: req.method, url: req.url, headers: req.headers, body: req.body });
    log.push(`string.${op}`);

    const f = opts.fail?.[op];
    if (f) {
      const n = failCounts.get(op) ?? 0;
      if (f.times === undefined || n < f.times) {
        failCounts.set(op, n + 1);
        if (f.raw !== undefined) return new Response(f.raw, { status: f.status, headers: { "content-type": "text/html" } });
        return problem(f.status, f.code ?? `code_${f.status}`, { retryAfter: f.retryAfter, retryAfterMs: f.retryAfterMs });
      }
    }

    switch (op) {
      case "createSession":
        return json(201, { id: "sess-1", cdpUrl: SECRET_CDP, watchUrl: WATCH_URL, status: "running" });
      case "endSession":
        return new Response(null, { status: 204 });
      case "createHandoff":
        return json(201, { id: "ho-1", state: "pending", url: SECRET_HANDOFF, expiresAt: "2026-12-12T12:08:00Z" });
      case "getHandoff": {
        const state = states[Math.min(handoffReads, states.length - 1)];
        handoffReads++;
        const open = state === "pending" || state === "claimed";
        return json(200, { id: "ho-1", state, ...(open || opts.urlAlways ? { url: SECRET_HANDOFF } : {}) });
      }
      case "completeHandoff":
        return json(200, { id: "ho-1", state: "completed" });
      case "cancelHandoff":
        return json(200, { id: "ho-1", state: "canceled" });
      case "listFiles":
        return json(200, { files: downloaded ? [fileEntry()] : [] });
      case "fetchFile":
        if (u.searchParams.get("path") !== "downloads/guid-1") return problem(404, "file_not_found");
        return new Response(pdf.slice() as BlobPart, { status: 200, headers: { "content-type": opts.contentType ?? "application/pdf" } });
      case "deleteAllFiles":
        return new Response(null, { status: 204 });
      default:
        return problem(404, "not_found");
    }
  };

  const fetchMock = vi.fn(handler);
  return {
    fetch: fetchMock as unknown as typeof fetch,
    fetchMock,
    calls,
    ops: () => calls.map((c) => c.op),
    callsOf: (op: Op) => calls.filter((c) => c.op === op),
    markDownloaded: () => {
      downloaded = true;
    },
  };
}
export type FakeStringApi = ReturnType<typeof fakeStringApi>;

// ---------------------------------------------------------------------------------------------------------------
// Fake CDP browser (the PortalBrowser subset). Pushes `page.*` / `browser.close` into `log`.
export function fakeBrowser(
  api: { markDownloaded(): void },
  log: string[],
  o: { loggedInCount?: number; downloadName?: string; closeThrows?: boolean; noPages?: boolean } = {},
) {
  const page = {
    goto: vi.fn(async (url: string) => {
      log.push(`page.goto ${url}`);
      return null;
    }),
    locator: vi.fn((sel: string) => ({
      count: vi.fn(async () => {
        log.push(`page.count ${sel}`);
        return sel.includes("portal-logged-in") ? (o.loggedInCount ?? 1) : 1;
      }),
      click: vi.fn(async () => {
        log.push(`page.click ${sel}`);
        if (sel.includes("invoice-download")) api.markDownloaded();
      }),
    })),
    waitForEvent: vi.fn(async (event: string, _opts?: { timeout?: number }) => {
      log.push(`page.waitForEvent ${event}`);
      return { suggestedFilename: () => o.downloadName ?? "invoice-2026-12.pdf" };
    }),
  };
  const context = {
    pages: () => (o.noPages ? [] : [page]),
    newPage: vi.fn(async () => {
      log.push("context.newPage");
      return page;
    }),
  };
  const browser = {
    contexts: vi.fn(() => [context]),
    close: vi.fn(async () => {
      log.push("browser.close");
      if (o.closeThrows) throw new Error(`close failed ${SECRET_CDP}`);
    }),
  };
  return { browser, page, context };
}

/** A fake clock: sleep(ms) advances now() by ms instantly. Guards against runaway poll loops. */
export function fakeClock(start = Date.parse("2026-12-12T12:00:00Z")) {
  let t = start;
  let sleeps = 0;
  return {
    now: vi.fn(() => t),
    sleep: vi.fn(async (ms: number) => {
      sleeps++;
      if (sleeps > 5000) throw new Error("runaway poll loop in test");
      t += ms;
    }),
    elapsed: () => t - start,
  };
}

export const UPLOAD_ID = "11111111-1111-4111-8111-111111111111";

/** Everything runPortalJob needs, faked. `real` drops deps so the module's real defaults are used. */
export async function setupRun(
  o: {
    api?: FakeStringOptions;
    browser?: { loggedInCount?: number; downloadName?: string; closeThrows?: boolean; noPages?: boolean };
    real?: ("ingest" | "auditAndDraft")[];
    portalUrl?: string;
  } = {},
) {
  const log: string[] = [];
  const api = fakeStringApi(o.api, log);
  const { StringClient } = await loadString();
  const client = new StringClient({ apiKey: API_KEY, fetch: api.fetch });
  const fb = fakeBrowser(api, log, { downloadName: o.api?.downloadName, ...o.browser });
  const clock = fakeClock();
  const connect = vi.fn(async (_cdpUrl: string) => {
    log.push("connect");
    return fb.browser;
  });
  const ingest = vi.fn(async (_i: { bytes: Uint8Array; fileName: string }) => ({ uploadId: UPLOAD_ID, extractionSource: "pdf" as const }));
  const auditAndDraft = vi.fn(async (): Promise<AuditOutcome> => ({ outcome: "nothing_found" }));
  const deps: RunDeps = { client, connect, ingest, auditAndDraft, sleep: clock.sleep, now: clock.now, portalUrl: o.portalUrl ?? PORTAL_LOGIN };
  for (const k of o.real ?? []) delete deps[k];
  const { createJob, getJob } = await loadJob();
  const { runPortalJob } = await loadRun();
  const job = await createJob();
  const run = () => runPortalJob(job.id, deps);
  const reload = async () => (await getJob(job.id)) as PortalJob;
  return { log, api, client, fb, clock, connect, ingest, auditAndDraft, deps, job, run, reload };
}

/** Index of the first log entry matching `pred`, else -1. */
export const indexOf = (log: string[], pred: (s: string) => boolean) => log.findIndex(pred);
export const lastIndexOf = (log: string[], pred: (s: string) => boolean) => {
  for (let i = log.length - 1; i >= 0; i--) if (pred(log[i])) return i;
  return -1;
};

/** Portal env shared by the suites: memory store, the deployment host recoup.test, a String key. */
export function stubPortalEnv(dataSource: "fixture" | "upload" | "live" = "fixture"): void {
  vi.stubEnv("RECOUP_STORE", "memory");
  vi.stubEnv("DATA_SOURCE", dataSource);
  vi.stubEnv("URL", SITE);
  vi.stubEnv("DEPLOY_PRIME_URL", undefined);
  vi.stubEnv("PORTAL_ALLOWED_HOST", undefined);
  vi.stubEnv("STRING_API_KEY", API_KEY);
  vi.stubEnv("PORTAL_NUDGE_EMAIL", undefined);
  vi.stubEnv("PORTAL_NUDGE_DATE", undefined);
  vi.stubEnv("ALLOW_REAL_RECIPIENTS", "false");
}
