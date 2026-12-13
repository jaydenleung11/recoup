// Deploy previews: process.env.URL is the PRODUCTION url there, so everything must key off the request's own origin/host.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStore } from "../../lib/store";
import {
  SITE,
  clearStore,
  expectNoSecrets,
  fakeStringApi,
  loadAllowlist,
  loadJob,
  loadRoute,
  loadRun,
  readRequest,
  setupRun,
  spyConsole,
  stubPortalEnv,
  type PortalJob,
} from "./helpers";

const PREVIEW_HOST = "deploy-preview-16--recoup.test";
const PREVIEW = `https://${PREVIEW_HOST}`;
const PREVIEW_LOGIN = `${PREVIEW}/api/demo-portal/login`;
const PREVIEW_INVOICES = `${PREVIEW}/api/demo-portal/invoices`;

let consoleSpy: ReturnType<typeof spyConsole>;

beforeEach(async () => {
  stubPortalEnv("fixture");
  consoleSpy = spyConsole();
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("allowlist with a request host", () => {
  it("allowedPortalHost: PORTAL_ALLOWED_HOST > requestHost > URL > DEPLOY_PRIME_URL", async () => {
    const { allowedPortalHost } = await loadAllowlist();
    vi.stubEnv("DEPLOY_PRIME_URL", "https://prime.recoup.test");
    expect(allowedPortalHost()).toBe("recoup.test");
    expect(allowedPortalHost("Deploy-Preview-16--Recoup.test")).toBe(PREVIEW_HOST);
    vi.stubEnv("URL", undefined);
    expect(allowedPortalHost()).toBe("prime.recoup.test");
    expect(allowedPortalHost(PREVIEW_HOST)).toBe(PREVIEW_HOST);
    vi.stubEnv("PORTAL_ALLOWED_HOST", "  Pinned.Recoup.test ");
    expect(allowedPortalHost(PREVIEW_HOST)).toBe("pinned.recoup.test");
  });

  it("defaultPortalUrl(host) and assertAllowedPortalUrl(raw, allowed) use the given host", async () => {
    const { defaultPortalUrl, assertAllowedPortalUrl } = await loadAllowlist();
    expect(defaultPortalUrl(PREVIEW_HOST)).toBe(PREVIEW_LOGIN);
    expect(defaultPortalUrl()).toBe(`${SITE}/api/demo-portal/login`);
    expect(assertAllowedPortalUrl(PREVIEW_LOGIN, PREVIEW_HOST).href).toBe(PREVIEW_LOGIN);
    expect(() => assertAllowedPortalUrl(`${SITE}/api/demo-portal/login`, PREVIEW_HOST)).toThrow();
    expect(() => assertAllowedPortalUrl(PREVIEW_LOGIN)).toThrow(); // default allowed host is still URL's
  });
});

describe("runPortalJob on a preview host", () => {
  it("opens and verifies the portal on deps.host, not URL's host", async () => {
    const s = await setupRun({ portalUrl: undefined });
    delete s.deps.portalUrl;
    s.deps.host = PREVIEW_HOST;
    await s.run();
    expect(s.api.callsOf("createSession")).toHaveLength(1);
    const gotos = s.log.filter((l) => l.startsWith("page.goto "));
    expect(gotos).toEqual([`page.goto ${PREVIEW_LOGIN}`, `page.goto ${PREVIEW_INVOICES}`]);
    expect((await s.reload()).status).toBe("done");
  });

  it("PORTAL_ALLOWED_HOST wins over deps.host", async () => {
    vi.stubEnv("PORTAL_ALLOWED_HOST", "pinned.recoup.test");
    const s = await setupRun();
    delete s.deps.portalUrl;
    s.deps.host = PREVIEW_HOST;
    await s.run();
    const gotos = s.log.filter((l) => l.startsWith("page.goto "));
    expect(gotos[0]).toBe("page.goto https://pinned.recoup.test/api/demo-portal/login");
  });

  it("a deps.portalUrl on another host than allowedPortalHost(deps.host) is refused before any String session", async () => {
    const s = await setupRun({ portalUrl: `${SITE}/api/demo-portal/login` });
    s.deps.host = PREVIEW_HOST;
    await s.run();
    expect(s.api.calls).toHaveLength(0);
    const job = await s.reload();
    expect(job.status).toBe("failed");
    expect(job.errorCode).toBe("portal_not_allowed");
  });

  it("a deps.portalUrl on deps.host is accepted", async () => {
    const s = await setupRun({ portalUrl: PREVIEW_LOGIN });
    s.deps.host = PREVIEW_HOST;
    await s.run();
    expect(s.api.callsOf("createSession")).toHaveLength(1);
    expect((await s.reload()).status).toBe("done");
  });
});

describe("runPortalJob claim retries", () => {
  const key = (id: string) => `portal-job/${id}`;

  it("exports CLAIM_ATTEMPTS = 10 and CLAIM_RETRY_MS = 3000", async () => {
    const run = await loadRun();
    expect(run.CLAIM_ATTEMPTS).toBe(10);
    expect(run.CLAIM_RETRY_MS).toBe(3000);
  });

  it("a job that appears on a later attempt is run normally", async () => {
    const s = await setupRun();
    const store = getStore();
    const saved = (await store.get<PortalJob>(key(s.job.id))) as PortalJob;
    await store.delete(key(s.job.id));
    let n = 0;
    const realSleep = s.clock.sleep;
    s.deps.sleep = vi.fn(async (ms: number) => {
      n++;
      if (n === 2) await store.set(key(s.job.id), saved);
      await realSleep(ms);
    });
    await s.run();
    expect(s.api.callsOf("createSession")).toHaveLength(1);
    expect((await s.reload()).status).toBe("done");
    // The first claim sleeps used the retry interval.
    expect((s.deps.sleep as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(3000);
  });

  it("a job that never appears: 10 attempts, no String calls, one 'not claimed: missing' line", async () => {
    const s = await setupRun();
    await getStore().delete(key(s.job.id));
    const sleep = vi.fn(async (_ms: number) => {});
    s.deps.sleep = sleep;
    await s.run();
    expect(s.api.calls).toHaveLength(0);
    expect(sleep).toHaveBeenCalledTimes(9);
    const lines = consoleSpy.text().split("\n").filter((l) => l.includes("[portal]"));
    expect(lines).toEqual([`[portal] ${s.job.id} not claimed: missing`]);
  });

  it("a job that exists but is not queued is not retried and logs its status", async () => {
    const s = await setupRun();
    const { updateJob } = await loadJob();
    await updateJob(s.job.id, { status: "failed", errorCode: "portal_error" });
    const sleep = vi.fn(async (_ms: number) => {});
    s.deps.sleep = sleep;
    await s.run();
    expect(sleep).not.toHaveBeenCalled();
    expect(s.api.calls).toHaveLength(0);
    expect(consoleSpy.text()).toMatch(new RegExp(`^\\[portal\\] ${s.job.id} not claimed: failed$`, "m"));
  });

  it("a store that throws is logged by error name only and never rethrown", async () => {
    const s = await setupRun();
    const store = getStore();
    vi.spyOn(store, "get").mockRejectedValue(new Error("boom https://iad.browser.usestring.ai/SECRET-CDP-xyz"));
    await expect(s.run()).resolves.toBeUndefined();
    expect(s.api.calls).toHaveLength(0);
    const text = consoleSpy.text();
    expect(text).toMatch(new RegExp(`^\\[portal\\] ${s.job.id} claim failed Error$`, "m"));
    expect(text).not.toContain("boom");
    expectNoSecrets(text, "console");
  });

  it("an invalid job id makes no String calls and does not hang", async () => {
    const s = await setupRun();
    const { runPortalJob } = await loadRun();
    await runPortalJob("../../etc", s.deps);
    expect(s.api.calls).toHaveLength(0);
  });
});

describe("POST /api/portal/start on a preview", () => {
  type StartRoute = { POST(req: Request): Promise<Response> };
  const startAt = async (origin: string, body: unknown = {}) => {
    const { POST } = await loadRoute<StartRoute>("../../app/api/portal/start/route");
    return POST(
      new Request(`${origin}/api/portal/start`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  };
  const stub = () => {
    const urls: string[] = [];
    const bodies: (string | undefined)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const r = await readRequest(input, init);
        urls.push(r.url);
        bodies.push(r.body);
        return new Response(null, { status: 202 });
      }),
    );
    return { urls, bodies };
  };

  it("triggers the background function on the request's own origin", async () => {
    const net = stub();
    const res = await startAt(PREVIEW);
    expect(res.status).toBe(202);
    const { jobId } = (await res.json()) as { jobId: string };
    expect(net.urls).toEqual([`${PREVIEW}/api/background/portal-fetch`]);
    expect(JSON.parse(net.bodies[0] as string)).toEqual({ jobId });
  });

  it("does not trigger anything when URL is unset", async () => {
    vi.stubEnv("URL", undefined);
    const net = stub();
    expect((await startAt(PREVIEW)).status).toBe(202);
    expect(net.urls).toEqual([]);
  });

  it("an explicit portalUrl is validated against the request's host", async () => {
    stub();
    expect((await startAt(PREVIEW, { portalUrl: PREVIEW_LOGIN })).status).toBe(202);
    await clearStore();
    expect((await startAt(PREVIEW, { portalUrl: `${SITE}/api/demo-portal/login` })).status).toBe(400);
  });

  it("PORTAL_ALLOWED_HOST still wins for an explicit portalUrl", async () => {
    vi.stubEnv("PORTAL_ALLOWED_HOST", "pinned.recoup.test");
    stub();
    expect((await startAt(PREVIEW, { portalUrl: PREVIEW_LOGIN })).status).toBe(400);
    expect((await startAt(PREVIEW, { portalUrl: "https://pinned.recoup.test/api/demo-portal/login" })).status).toBe(202);
  });
});

describe("netlify/functions/portal-fetch-background", () => {
  const fnPath = "../../netlify/functions/portal-fetch-background"; // variable: tsc cannot resolve the .mts entry
  const loadFn = async () => (await import(/* @vite-ignore */ fnPath)) as { default(req: Request): Promise<void> };
  const JOB = "33333333-3333-4333-8333-333333333333";
  it("passes the request's host to runPortalJob", async () => {
    vi.resetModules();
    const runPortalJob = vi.fn(async () => {});
    vi.doMock("../../lib/portal/run", () => ({ runPortalJob }));
    const mod = await loadFn();
    await mod.default(
      new Request(`${PREVIEW}/api/background/portal-fetch`, { method: "POST", body: JSON.stringify({ jobId: JOB }) }),
    );
    expect(runPortalJob).toHaveBeenCalledExactlyOnceWith(JOB, { host: PREVIEW_HOST });
    vi.doUnmock("../../lib/portal/run");
  });

  it("an invalid body does not call runPortalJob", async () => {
    vi.resetModules();
    const runPortalJob = vi.fn(async () => {});
    vi.doMock("../../lib/portal/run", () => ({ runPortalJob }));
    const mod = await loadFn();
    await mod.default(new Request(`${PREVIEW}/api/background/portal-fetch`, { method: "POST", body: JSON.stringify({ jobId: "nope" }) }));
    await mod.default(new Request(`${PREVIEW}/api/background/portal-fetch`, { method: "POST", body: "not json" }));
    expect(runPortalJob).not.toHaveBeenCalled();
    vi.doUnmock("../../lib/portal/run");
  });
});

describe("portal modules stay out of the Next request scope", () => {
  it("pipeline and nudge do not (transitively) import next/navigation", async () => {
    vi.resetModules();
    vi.doMock("next/navigation", () => {
      throw new Error("next/navigation imported");
    });
    try {
      await expect(import("../../lib/portal/pipeline")).resolves.toBeDefined();
      await expect(import("../../lib/portal/nudge")).resolves.toBeDefined();
    } finally {
      vi.doUnmock("next/navigation");
    }
  });
});

void fakeStringApi;
