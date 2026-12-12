// lib/portal/string-client.ts (Lane 2, portal-fetch). String Browser REST client (docs.usestring.ai/string-browser/api).
// cdpUrl, watchUrl and handoff urls are credentials: watchUrl is dropped here; cdpUrl and the handoff url are returned to
// the caller only, and never appear in an error. Errors carry the problem `code` only, never `detail`.
import { PortalError } from "./errors";

export type HandoffState = "pending" | "claimed" | "completed" | "failed" | "canceled" | "expired";
export interface StringFile {
  state: string;
  path: string;
  size?: number;
  sha256?: string;
  guid?: string;
  suggestedFilename?: string;
}

export class StringError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryAfterMs?: number;
  constructor(code: string, status: number, retryAfterMs?: number) {
    super(code);
    this.name = "StringError";
    this.code = code;
    this.status = status;
    if (retryAfterMs !== undefined) this.retryAfterMs = retryAfterMs;
  }
}

const SAFE_CODE = /^[a-z][a-z0-9_]{0,63}$/;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function toError(res: Response): Promise<StringError> {
  let code = `string_http_${res.status}`;
  let retryAfterMs: number | undefined;
  try {
    const body = (await res.json()) as { code?: unknown; retryAfterMs?: unknown };
    if (typeof body.code === "string" && SAFE_CODE.test(body.code)) code = body.code;
    if (typeof body.retryAfterMs === "number" && Number.isFinite(body.retryAfterMs)) retryAfterMs = body.retryAfterMs;
  } catch {
    // Not JSON: keep the status code.
  }
  if (retryAfterMs === undefined) {
    const s = Number(res.headers.get("retry-after"));
    if (Number.isFinite(s) && s > 0) retryAfterMs = s * 1000;
  }
  return new StringError(code, res.status, retryAfterMs);
}

export class StringClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(o: { apiKey: string; baseUrl?: string; fetch?: typeof fetch }) {
    this.apiKey = o.apiKey;
    this.baseUrl = (o.baseUrl ?? "https://browser.usestring.ai").replace(/\/+$/, "");
    this.fetchImpl = o.fetch ?? ((...a: Parameters<typeof fetch>) => globalThis.fetch(...a));
  }

  private async req(method: string, path: string, o: { body?: unknown; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { authorization: `Bearer ${this.apiKey}`, ...o.headers };
    if (o.body !== undefined) headers["content-type"] = "application/json";
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new StringError("string_unreachable", 0); // the fetch error can quote the URL
    }
    if (!res.ok) throw await toError(res);
    return res;
  }

  private sid = (id: string) => `/v1/sessions/${encodeURIComponent(id)}`;

  async createSession(body: Record<string, unknown>): Promise<{ id: string; cdpUrl: string }> {
    const s = (await (await this.req("POST", "/v1/sessions", { body })).json()) as { id: string; cdpUrl: string };
    return { id: s.id, cdpUrl: s.cdpUrl };
  }

  async endSession(id: string): Promise<void> {
    try {
      await this.req("DELETE", this.sid(id));
    } catch (err) {
      if (err instanceof StringError && [404, 409, 410].includes(err.status)) return;
      throw err;
    }
  }

  async createHandoff(
    sessionId: string,
    body: { message: string; timeout: string },
    idempotencyKey: string,
  ): Promise<{ id: string; state: HandoffState }> {
    const res = await this.req("POST", `${this.sid(sessionId)}/handoffs`, { body, headers: { "idempotency-key": idempotencyKey } });
    const h = (await res.json()) as { id: string; state: HandoffState };
    return { id: h.id, state: h.state };
  }

  async getHandoff(sessionId: string, handoffId: string): Promise<{ id: string; state: HandoffState; url?: string }> {
    const res = await this.req("GET", `${this.sid(sessionId)}/handoffs/${encodeURIComponent(handoffId)}`);
    const h = (await res.json()) as { id: string; state: HandoffState; url?: string };
    return typeof h.url === "string" ? { id: h.id, state: h.state, url: h.url } : { id: h.id, state: h.state };
  }

  private async endHandoff(sessionId: string, handoffId: string, action: "complete" | "cancel") {
    try {
      await this.req("POST", `${this.sid(sessionId)}/handoffs/${encodeURIComponent(handoffId)}/${action}`, {
        body: action === "complete" ? {} : undefined,
      });
    } catch (err) {
      if (err instanceof StringError && err.code === "handoff_ended") return;
      throw err;
    }
  }
  completeHandoff = (sessionId: string, handoffId: string) => this.endHandoff(sessionId, handoffId, "complete");
  cancelHandoff = (sessionId: string, handoffId: string) => this.endHandoff(sessionId, handoffId, "cancel");

  async listFiles(sessionId: string): Promise<StringFile[]> {
    const body = (await (await this.req("GET", `${this.sid(sessionId)}/files`)).json()) as { files?: StringFile[] };
    return Array.isArray(body.files) ? body.files : [];
  }

  async fetchFile(sessionId: string, path: string): Promise<{ bytes: Uint8Array; contentType: string }> {
    const res = await this.req("GET", `${this.sid(sessionId)}/files?path=${encodeURIComponent(path)}`);
    return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get("content-type") ?? "" };
  }

  /** DELETE ?all=true; a 503 is retried (3 attempts in all). */
  async deleteAllFiles(sessionId: string): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await this.req("DELETE", `${this.sid(sessionId)}/files?all=true`);
        return;
      } catch (err) {
        if (!(err instanceof StringError && err.status === 503) || attempt >= 3) throw err;
        await sleep(Math.min(err.retryAfterMs ?? 500, 2000));
      }
    }
  }
}

export function getStringClient(): StringClient {
  const apiKey = process.env.STRING_API_KEY;
  if (!apiKey) throw new PortalError("portal_unavailable");
  return new StringClient({ apiKey });
}
