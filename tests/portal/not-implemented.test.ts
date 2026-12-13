// NOT-IMPLEMENTED (no mocks): on this base, Lane 3's real extraction is a stub that throws NotImplemented outside fixture
// mode. DATA_SOURCE=upload must end the portal job cleanly as extraction_failed, telling the renter to upload manually.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MANUAL_MESSAGE,
  clearStore,
  expectNoSecrets,
  setupRun,
  spyConsole,
  storeDump,
  stubPortalEnv,
} from "./helpers";

let consoleSpy: ReturnType<typeof spyConsole>;

beforeEach(async () => {
  stubPortalEnv("upload");
  consoleSpy = spyConsole();
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("runPortalJob with Lane 3 unmocked (DATA_SOURCE=upload)", () => {
  it("ends failed extraction_failed with the manual-upload message; teardown ran; nothing leaked", async () => {
    const s = await setupRun({ real: ["ingest", "auditAndDraft"] });
    await expect(s.run()).resolves.not.toBeInstanceOf(Error);
    const job = await s.reload();
    expect(job.status).toBe("failed");
    expect(job.errorCode).toBe("extraction_failed");
    expect(job.message).toBe(MANUAL_MESSAGE);
    expect(job.message).toMatch(/upload it manually/);
    expect(job.origin).toBe("portal-demo");
    expect(s.fb.browser.close).toHaveBeenCalled();
    expect(s.api.callsOf("deleteAllFiles").length).toBeGreaterThanOrEqual(1);
    expect(s.api.callsOf("endSession").length).toBeGreaterThanOrEqual(1);
    expect(s.log.lastIndexOf("string.deleteAllFiles")).toBeLessThan(s.log.lastIndexOf("string.endSession"));
    expect(consoleSpy.errorLines()).toContain(`[portal] ${s.job.id} failed extraction_failed`);
    expectNoSecrets(await storeDump(), "store");
    expectNoSecrets(consoleSpy.text(), "console");
  });
});
