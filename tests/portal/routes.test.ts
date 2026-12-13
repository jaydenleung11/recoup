// POST /api/portal/start and GET /api/portal/status/[id]. Global fetch is stubbed: String and the background trigger are fakes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStore } from "../../lib/store";
import {
  SECRET_HANDOFF,
  SITE,
  clearStore,
  expectNoSecrets,
  fakeStringApi,
  loadJob,
  loadRoute,
  readRequest,
  spyConsole,
  storeDump,
  stubPortalEnv,
  type FakeStringApi,
  type FakeStringOptions,
  type PortalJob,
  type RouteCtx,
} from "./helpers";

type StartRoute = { POST(req: Request): Promise<Response> };
type StatusRoute = { GET(req: Request, ctx: RouteCtx): Promise<Response> };
type NetCall = { url: string; method: string; body: string | undefined };

let net: NetCall[];
let stringApi: FakeStringApi;
let consoleSpy: ReturnType<typeof spyConsole>;

function stubNetwork(opts: FakeStringOptions = {}) {
  stringApi = fakeStringApi(opts);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const r = await readRequest(input, init);
      net.push({ url: r.url, method: r.method, body: r.body });
      const u = new URL(r.url);
      if (u.host === "browser.usestring.ai") return stringApi.fetch(input, init);
      if (u.pathname === "/api/background/portal-fetch") {
        await new Promise((res) => setTimeout(res, 150)); // Netlify answers 202 quickly, not instantly
        return new Response(null, { status: 202 });
      }
      return new Response("not found", { status: 404 });
    }),
  );
}

const start = async (body: unknown = {}) => {
  const { POST } = await loadRoute<StartRoute>("../../app/api/portal/start/route");
  return POST(
    new Request(`${SITE}/api/portal/start`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
};
const status = async (id: string) => {
  const { GET } = await loadRoute<StatusRoute>("../../app/api/portal/status/[id]/route");
  return GET(new Request(`${SITE}/api/portal/status/${encodeURIComponent(id)}`), { params: Promise.resolve({ id }) });
};
const stringCalls = () => net.filter((c) => new URL(c.url).host === "browser.usestring.ai");
const jobKeys = () => getStore().list("portal-job/");

beforeEach(async () => {
  stubPortalEnv("fixture");
  net = [];
  stubNetwork();
  consoleSpy = spyConsole();
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/portal/start", () => {
  it("returns 202 {jobId, status: queued} in under 1000 ms without touching String", async () => {
    // Load the route and job modules first: the bar is for request handling, not a cold module import.
    const { POST } = await loadRoute<StartRoute>("../../app/api/portal/start/route");
    const { getJob } = await loadJob();
    const req = new Request(`${SITE}/api/portal/start`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const t0 = performance.now();
    const res = await POST(req);
    const elapsed = performance.now() - t0;
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body).toEqual({ jobId: expect.stringMatching(/^[0-9a-f-]{36}$/), status: "queued" });
    expect(elapsed).toBeLessThan(1000);
    expect(stringCalls()).toEqual([]);
    expect(await getJob(body.jobId)).toMatchObject({ id: body.jobId, status: "queued", origin: "portal-demo" });
  });

  it("triggers POST {URL}/api/background/portal-fetch with {jobId}", async () => {
    const res = await start();
    const { jobId } = await res.json();
    const trigger = net.filter((c) => c.url === `${SITE}/api/background/portal-fetch`);
    expect(trigger).toHaveLength(1);
    expect(trigger[0].method).toBe("POST");
    expect(JSON.parse(trigger[0].body ?? "null")).toEqual({ jobId });
  });

  it("skips the trigger when URL is unset", async () => {
    vi.stubEnv("URL", undefined);
    vi.stubEnv("PORTAL_ALLOWED_HOST", "recoup.test");
    const res = await start();
    expect(res.status).toBe(202);
    expect(net).toEqual([]);
  });

  it("accepts an explicit allowed portalUrl", async () => {
    const res = await start({ portalUrl: `${SITE}/api/demo-portal/login` });
    expect(res.status).toBe(202);
  });

  it.each(["https://evil.test/api/demo-portal/login", "https://residents.example-property.com/login", `${SITE}/api/inquiries`])(
    "400 portal_not_allowed for %s: no job stored, fetch never called",
    async (portalUrl) => {
      const res = await start({ portalUrl });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe("portal_not_allowed");
      expect(await jobKeys()).toEqual([]);
      expect(net).toEqual([]);
    },
  );

  it("503 portal_unavailable without STRING_API_KEY; no job, no fetch", async () => {
    vi.stubEnv("STRING_API_KEY", undefined);
    const res = await start();
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("portal_unavailable");
    expect(await jobKeys()).toEqual([]);
    expect(net).toEqual([]);
  });

  it("409 portal_job_active while another job is active", async () => {
    const { createJob } = await loadJob();
    await createJob();
    const res = await start();
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("portal_job_active");
    expect(await jobKeys()).toHaveLength(1);
    expect(stringCalls()).toEqual([]);
  });

  it("a finished or stale job does not block a new one", async () => {
    const { createJob, updateJob } = await loadJob();
    const done = await createJob();
    await updateJob(done.id, { status: "done", outcome: "nothing_found" });
    const stale = await createJob();
    const old = new Date(Date.now() - 20 * 60_000).toISOString();
    await updateJob(stale.id, { status: "awaiting_signin", createdAt: old, updatedAt: old });
    expect((await start()).status).toBe(202);
  });
});

describe("GET /api/portal/status/[id]", () => {
  async function jobIn(patch: Partial<PortalJob>): Promise<PortalJob> {
    const { createJob, updateJob } = await loadJob();
    const job = await createJob();
    await updateJob(job.id, patch);
    return job;
  }

  it.each(["pending", "claimed"] as const)(
    "awaiting_signin + live handoff %s -> handoffUrl, no-store, no session/handoff ids, url never stored",
    async (state) => {
      stubNetwork({ handoffStates: [state] });
      const job = await jobIn({ status: "awaiting_signin", sessionId: "sess-1", handoffId: "ho-1" });
      const res = await status(job.id);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control") ?? "").toContain("no-store");
      const text = await res.text();
      const body = JSON.parse(text);
      expect(body.handoffUrl).toBe(SECRET_HANDOFF);
      expect(body.demo).toBe(true);
      expect(body.job).toMatchObject({ id: job.id, status: "awaiting_signin", origin: "portal-demo" });
      expect("sessionId" in body.job).toBe(false);
      expect("handoffId" in body.job).toBe(false);
      expect(text).not.toContain("sess-1");
      expect(text).not.toContain("ho-1");
      expect(stringCalls().map((c) => new URL(c.url).pathname)).toContain("/v1/sessions/sess-1/handoffs/ho-1");
      expectNoSecrets(await storeDump(), "store");
      expectNoSecrets(consoleSpy.text(), "console");
    },
  );

  it.each(["completed", "expired", "canceled", "failed"] as const)(
    "awaiting_signin + live handoff %s -> no handoffUrl (even if String returned one)",
    async (state) => {
      stubNetwork({ handoffStates: [state], urlAlways: true });
      const job = await jobIn({ status: "awaiting_signin", sessionId: "sess-1", handoffId: "ho-1" });
      const res = await status(job.id);
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(JSON.parse(text).handoffUrl).toBeUndefined();
      expect(text).not.toContain("SECRET-HANDOFF");
      expectNoSecrets(await storeDump(), "store");
    },
  );

  it.each(["queued", "starting", "verifying", "downloading", "extracting", "auditing", "done", "failed"])(
    "job status %s -> no handoffUrl",
    async (jobStatus) => {
      stubNetwork({ handoffStates: ["pending"] });
      const job = await jobIn({ status: jobStatus, sessionId: "sess-1", handoffId: "ho-1" });
      const res = await status(job.id);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control") ?? "").toContain("no-store");
      const text = await res.text();
      const body = JSON.parse(text);
      expect(body.handoffUrl).toBeUndefined();
      expect(body.job.status).toBe(jobStatus);
      expect(text).not.toContain("SECRET-HANDOFF");
      expect("sessionId" in body.job).toBe(false);
      expect("handoffId" in body.job).toBe(false);
    },
  );

  it.each(["33333333-3333-4333-8333-333333333333", "not-a-uuid", "../../etc/passwd"])("404 portal_job_not_found for %s", async (id) => {
    const res = await status(id);
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe("portal_job_not_found");
  });
});
