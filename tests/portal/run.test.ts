// runPortalJob: the background run. String REST is a fake fetch behind the real StringClient; the CDP browser is a fake
// PortalBrowser; ingest/auditAndDraft are fakes. Teardown, error mapping, sign-in verification and credential hygiene.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EXPECTED_SESSION_OPTIONS,
  MANUAL_MESSAGE,
  PORTAL_INVOICES,
  PORTAL_LOGIN,
  SECRET_CDP,
  UPLOAD_ID,
  clearStore,
  expectNoSecrets,
  indexOf,
  lastIndexOf,
  loadErrors,
  loadJob,
  loadRun,
  loadSession,
  pdfBytes,
  setupRun,
  sha256Hex,
  spyConsole,
  storeDump,
  stubPortalEnv,
  type PortalJob,
} from "./helpers";

let consoleSpy: ReturnType<typeof spyConsole>;

beforeEach(async () => {
  stubPortalEnv("fixture");
  consoleSpy = spyConsole();
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Setup = Awaited<ReturnType<typeof setupRun>>;

async function expectClean(job?: PortalJob) {
  expectNoSecrets(await storeDump(), "store");
  expectNoSecrets(consoleSpy.text(), "console");
  if (job) expectNoSecrets(JSON.stringify(job), "job");
}

/** Teardown ran: browser closed, files deleted, session ended, files deleted BEFORE the session ended. */
function expectTeardown(s: Setup) {
  expect(s.fb.browser.close).toHaveBeenCalled();
  const del = lastIndexOf(s.log, (e) => e === "string.deleteAllFiles");
  const end = lastIndexOf(s.log, (e) => e === "string.endSession");
  expect(del, "deleteAllFiles called").toBeGreaterThanOrEqual(0);
  expect(end, "endSession called").toBeGreaterThanOrEqual(0);
  expect(del, "deleteAllFiles before endSession").toBeLessThan(end);
  expect(indexOf(s.log, (e) => e === "string.endSession"), "endSession only after deleteAllFiles").toBeGreaterThan(
    indexOf(s.log, (e) => e === "string.deleteAllFiles"),
  );
}

async function expectFailed(s: Setup, code: string): Promise<PortalJob> {
  const job = await s.reload();
  expect(job.status).toBe("failed");
  expect(job.errorCode).toBe(code);
  expect(job.message).toBe(MANUAL_MESSAGE);
  expect(job.origin).toBe("portal-demo");
  expect(consoleSpy.errorLines()).toEqual([`[portal] ${s.job.id} failed ${code}`]);
  return job;
}

describe("runPortalJob: success", () => {
  it("creates the session with SESSION_OPTIONS, connects with the cdpUrl, opens the portal login", async () => {
    const s = await setupRun();
    await s.run();
    const create = s.api.callsOf("createSession");
    expect(create).toHaveLength(1);
    expect(JSON.parse(create[0].body ?? "null")).toEqual(EXPECTED_SESSION_OPTIONS);
    expect(s.connect).toHaveBeenCalledTimes(1);
    expect(s.connect).toHaveBeenCalledWith(SECRET_CDP);
    expect(s.fb.page.goto.mock.calls[0][0]).toBe(PORTAL_LOGIN);
  });

  it("creates the handoff with Idempotency-Key portal-<jobId> and timeout 8m, then polls every 3 s", async () => {
    const s = await setupRun();
    await s.run();
    const ho = s.api.callsOf("createHandoff");
    expect(ho).toHaveLength(1);
    expect(ho[0].headers.get("idempotency-key")).toBe(`portal-${s.job.id}`);
    const body = JSON.parse(ho[0].body ?? "null");
    expect(body.timeout).toBe("8m");
    expect(typeof body.message).toBe("string");
    expect(body.message.length).toBeGreaterThan(0);
    expect(s.api.callsOf("getHandoff").length).toBeGreaterThanOrEqual(3); // pending, claimed, completed
    expect(s.clock.sleep).toHaveBeenCalledWith(3000);
  });

  it("makes no CDP calls while the handoff is open", async () => {
    const s = await setupRun();
    await s.run();
    const opened = indexOf(s.log, (e) => e === "string.createHandoff");
    const done = lastIndexOf(s.log, (e) => e === "string.getHandoff");
    expect(opened).toBeGreaterThanOrEqual(0);
    expect(s.log.slice(opened, done + 1).filter((e) => e.startsWith("page.") || e === "browser.close")).toEqual([]);
  });

  it("verifies the sign-in on the invoices page, completes the handoff, downloads, validates and ingests", async () => {
    const pdf = pdfBytes(512);
    const s = await setupRun({ api: { pdf } });
    await s.run();
    const doneHandoff = lastIndexOf(s.log, (e) => e === "string.getHandoff");
    const gotoInvoices = indexOf(s.log, (e) => e === `page.goto ${PORTAL_INVOICES}`);
    const verify = indexOf(s.log, (e) => e === 'page.count [data-testid="portal-logged-in"]');
    const click = indexOf(s.log, (e) => e === 'page.click [data-testid="invoice-download"]');
    expect(gotoInvoices).toBeGreaterThan(doneHandoff);
    expect(verify).toBeGreaterThan(gotoInvoices);
    expect(click).toBeGreaterThan(verify);
    expect(s.api.callsOf("completeHandoff")).toHaveLength(1);
    expect(s.fb.page.waitForEvent.mock.calls.map((c) => c[0])).toContain("download");
    // knownGuids are read before the click
    expect(indexOf(s.log, (e) => e === "string.listFiles")).toBeLessThan(click);
    expect(s.api.callsOf("fetchFile")).toHaveLength(1);
    expect(s.ingest).toHaveBeenCalledTimes(1);
    const arg = s.ingest.mock.calls[0][0];
    expect(Array.from(arg.bytes)).toEqual(Array.from(pdf));
    expect(arg.fileName).toBe("invoice-2026-12.pdf");
    expect(s.auditAndDraft).toHaveBeenCalledTimes(1);
  });

  it("ends done with origin portal-demo, uploadId, fileName, sha256 and the outcome", async () => {
    const pdf = pdfBytes(300);
    const s = await setupRun({ api: { pdf } });
    await s.run();
    const job = await s.reload();
    expect(job).toMatchObject({
      id: s.job.id,
      origin: "portal-demo",
      status: "done",
      uploadId: UPLOAD_ID,
      extractionSource: "pdf",
      fileName: "invoice-2026-12.pdf",
      sha256: sha256Hex(pdf),
      outcome: "nothing_found",
    });
    expect(job.errorCode).toBeUndefined();
    expect(consoleSpy.errorLines()).toEqual([]);
  });

  it("records a drafted outcome with draftId and findingIds", async () => {
    const s = await setupRun();
    s.auditAndDraft.mockResolvedValue({ outcome: "drafted", draftId: "inq-demo-0a1b2c3d", findingIds: ["f-1", "f-2"] });
    await s.run();
    expect(await s.reload()).toMatchObject({ status: "done", outcome: "drafted", draftId: "inq-demo-0a1b2c3d", findingIds: ["f-1", "f-2"] });
  });

  it("runs teardown on success: browser.close, deleteAllFiles, then endSession", async () => {
    const s = await setupRun();
    await s.run();
    expectTeardown(s);
  });

  it("never leaks the cdpUrl, watchUrl, handoff url or cookie into the store, console or job", async () => {
    const s = await setupRun();
    await s.run();
    await expectClean(await s.reload());
  });

  it("opens a new page when the context has none", async () => {
    const s = await setupRun({ browser: { noPages: true } });
    await s.run();
    expect(s.fb.context.newPage).toHaveBeenCalled();
    expect((await s.reload()).status).toBe("done");
  });

  it("a job runs once: a second run does nothing", async () => {
    const s = await setupRun();
    await s.run();
    await s.run();
    expect(s.api.callsOf("createSession")).toHaveLength(1);
  });

  it("a job that is not queued is not run", async () => {
    const s = await setupRun();
    const { updateJob } = await loadJob();
    await updateJob(s.job.id, { status: "failed", errorCode: "portal_error" });
    await s.run();
    expect(s.api.calls).toHaveLength(0);
    expect(s.connect).not.toHaveBeenCalled();
  });

  it("an unknown job id returns without throwing and without calling String", async () => {
    const s = await setupRun();
    const { runPortalJob } = await loadRun();
    await runPortalJob("22222222-2222-4222-8222-222222222222", s.deps);
    await runPortalJob("../../etc", s.deps);
    expect(s.api.calls).toHaveLength(0);
  });
});

describe("runPortalJob: allowlist", () => {
  it.each(["https://evil.test/api/demo-portal/login", "https://recoup.test/api/inquiries", "http://recoup.test/api/demo-portal/login"])(
    "refuses %s before createSession",
    async (portalUrl) => {
      const s = await setupRun({ portalUrl });
      await s.run();
      expect(s.api.calls).toHaveLength(0);
      expect(s.connect).not.toHaveBeenCalled();
      await expectFailed(s, "portal_not_allowed");
    },
  );
});

describe("runPortalJob: String errors", () => {
  const CODES: [number, string][] = [
    [429, "concurrency_limit"],
    [429, "rate_limited"],
    [402, "credits_exhausted"],
    [410, "session_ended"],
    [409, "handoff_open"],
    [409, "takeover_in_progress"],
  ];

  it.each(CODES)("createHandoff %i %s -> failed with that code, teardown ran, only the code logged", async (status, code) => {
    const s = await setupRun({ api: { fail: { createHandoff: { status, code, retryAfter: "5" } } } });
    await expect(s.run()).resolves.not.toBeInstanceOf(Error);
    const job = await expectFailed(s, code);
    expectTeardown(s);
    expect(s.ingest).not.toHaveBeenCalled();
    await expectClean(job);
  });

  it.each(CODES)("getHandoff %i %s -> failed with that code, the open handoff is canceled, teardown ran", async (status, code) => {
    const s = await setupRun({ api: { fail: { getHandoff: { status, code } } } });
    await s.run();
    const job = await expectFailed(s, code);
    expectTeardown(s);
    expect(s.api.callsOf("cancelHandoff").length).toBeGreaterThanOrEqual(1);
    expect(s.ingest).not.toHaveBeenCalled();
    await expectClean(job);
  });

  it("createSession 429 concurrency_limit -> failed concurrency_limit, never connects", async () => {
    const s = await setupRun({ api: { fail: { createSession: { status: 429, code: "concurrency_limit" } } } });
    await s.run();
    const job = await expectFailed(s, "concurrency_limit");
    expect(s.connect).not.toHaveBeenCalled();
    await expectClean(job);
  });

  it("a CDP connect failure whose message holds the cdpUrl -> portal_error, teardown ran, nothing leaked", async () => {
    const s = await setupRun();
    s.connect.mockRejectedValue(new Error(`connectOverCDP failed: ${SECRET_CDP}`));
    await s.run();
    const job = await expectFailed(s, "portal_error");
    expect(s.api.callsOf("deleteAllFiles").length).toBeGreaterThanOrEqual(1);
    expect(s.api.callsOf("endSession").length).toBeGreaterThanOrEqual(1);
    await expectClean(job);
  });

  it("an unexpected error in ingest -> portal_error with the manual-upload message", async () => {
    const s = await setupRun();
    s.ingest.mockRejectedValue(new Error(`weird ${SECRET_CDP}`));
    await s.run();
    const job = await expectFailed(s, "portal_error");
    expectTeardown(s);
    await expectClean(job);
  });

  it("a PortalError from ingest keeps its code (extraction_failed)", async () => {
    const { PortalError } = await loadErrors();
    const s = await setupRun();
    s.ingest.mockRejectedValue(new PortalError("extraction_failed"));
    await s.run();
    await expectFailed(s, "extraction_failed");
    expectTeardown(s);
  });
});

describe("runPortalJob: deadline", () => {
  it.each(["pending", "claimed"] as const)("a handoff left %s past JOB_DEADLINE_MS -> cancel, fail timeout, teardown", async (state) => {
    const { JOB_DEADLINE_MS } = await loadSession();
    const s = await setupRun({ api: { handoffStates: [state] } });
    await s.run();
    const job = await expectFailed(s, "timeout");
    expect(s.clock.elapsed()).toBeGreaterThanOrEqual(JOB_DEADLINE_MS - 3000);
    expect(s.clock.elapsed()).toBeLessThanOrEqual(JOB_DEADLINE_MS + 60_000);
    expect(s.api.callsOf("cancelHandoff").length).toBeGreaterThanOrEqual(1);
    expectTeardown(s);
    expect(s.log.some((e) => e === `page.goto ${PORTAL_INVOICES}`)).toBe(false);
    expect(s.ingest).not.toHaveBeenCalled();
    await expectClean(job);
  });

  it("a teardown step that throws does not stop the others", async () => {
    const s = await setupRun({
      api: {
        handoffStates: ["pending"],
        fail: { cancelHandoff: { status: 500, code: "internal" }, deleteAllFiles: { status: 500, code: "internal" } },
      },
      browser: { closeThrows: true },
    });
    await s.run();
    const job = await s.reload();
    expect(job.status).toBe("failed");
    expect(job.errorCode).toBe("timeout");
    expect(job.message).toBe(MANUAL_MESSAGE);
    expect(s.api.callsOf("cancelHandoff").length).toBeGreaterThanOrEqual(1);
    expect(s.fb.browser.close).toHaveBeenCalled();
    expect(s.api.callsOf("deleteAllFiles").length).toBeGreaterThanOrEqual(1);
    expect(s.api.callsOf("endSession").length).toBeGreaterThanOrEqual(1);
    expect(lastIndexOf(s.log, (e) => e === "string.deleteAllFiles")).toBeLessThan(lastIndexOf(s.log, (e) => e === "string.endSession"));
    await expectClean(job);
  });

  it("a throwing browser.close on the success path still ends the session; the job ends terminal", async () => {
    const s = await setupRun({ browser: { closeThrows: true } });
    await s.run();
    expect(s.api.callsOf("deleteAllFiles").length).toBeGreaterThanOrEqual(1);
    expect(s.api.callsOf("endSession").length).toBeGreaterThanOrEqual(1);
    expect(["done", "failed"]).toContain((await s.reload()).status);
    expectNoSecrets(consoleSpy.text(), "console");
  });

  it("an endSession failure does not throw out of runPortalJob", async () => {
    const s = await setupRun({ api: { fail: { endSession: { status: 500, code: "internal" } } } });
    await s.run();
    expect(["done", "failed"]).toContain((await s.reload()).status);
  });
});

describe("runPortalJob: sign-in verification", () => {
  it("person said Done but the logged-in element is missing -> signin_not_verified, nothing downloaded", async () => {
    const s = await setupRun({ browser: { loggedInCount: 0 } });
    await s.run();
    const job = await expectFailed(s, "signin_not_verified");
    expect(s.log).toContain(`page.goto ${PORTAL_INVOICES}`);
    expect(s.fb.page.waitForEvent).not.toHaveBeenCalled();
    expect(s.log.some((e) => e.startsWith('page.click [data-testid="invoice-download"]'))).toBe(false);
    expect(s.api.callsOf("fetchFile")).toHaveLength(0);
    expect(s.ingest).not.toHaveBeenCalled();
    expectTeardown(s);
    await expectClean(job);
  });

  it.each(["expired", "canceled", "failed"] as const)("handoff %s -> signin_<state>, nothing downloaded", async (state) => {
    const s = await setupRun({ api: { handoffStates: ["pending", state] } });
    await s.run();
    const job = await expectFailed(s, `signin_${state}`);
    expect(s.log).not.toContain(`page.goto ${PORTAL_INVOICES}`);
    expect(s.api.callsOf("fetchFile")).toHaveLength(0);
    expect(s.ingest).not.toHaveBeenCalled();
    expectTeardown(s);
    await expectClean(job);
  });
});

describe("runPortalJob: download validation", () => {
  it("a non-PDF content type -> unsupported_file_type, not ingested", async () => {
    const s = await setupRun({ api: { contentType: "text/html" } });
    await s.run();
    await expectFailed(s, "unsupported_file_type");
    expect(s.ingest).not.toHaveBeenCalled();
    expectTeardown(s);
  });

  it("bad magic -> unsupported_file_type, not ingested", async () => {
    const s = await setupRun({ api: { pdf: new TextEncoder().encode("<html>login</html>") } });
    await s.run();
    await expectFailed(s, "unsupported_file_type");
    expect(s.ingest).not.toHaveBeenCalled();
  });

  it("a listing sha256 that does not match the bytes -> checksum_mismatch", async () => {
    const s = await setupRun({ api: { listingSha256: "f".repeat(64) } });
    await s.run();
    await expectFailed(s, "checksum_mismatch");
    expect(s.ingest).not.toHaveBeenCalled();
    expectTeardown(s);
  });

  it("a listing without sha256 is still accepted and the computed sha256 recorded", async () => {
    const pdf = pdfBytes(222);
    const s = await setupRun({ api: { pdf, listingSha256: null } });
    await s.run();
    expect(await s.reload()).toMatchObject({ status: "done", sha256: sha256Hex(pdf) });
  });
});
