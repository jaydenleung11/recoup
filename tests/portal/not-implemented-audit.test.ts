// AUDIT STEP of runPortalJob (DATA_SOURCE=upload, lease on file). Extraction is mocked so ingest succeeds.
// 1. lib/detect's runAudit is mocked to throw NotImplemented (lib/errors): the job must end failed extraction_failed
//    with the manual-upload message, teardown runs, and nothing secret is logged or stored. Deterministic: it no longer
//    depends on Lane 3 shipping stubs.
// 2. With the real lib/detect + lib/explain (template drafts: no LLM credentials), the job ends done and
//    stores ONE draft for the findings; nothing is approved or sent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocKind } from "../../lib/contracts";
import { NotImplemented } from "../../lib/errors";
import { loadFixture } from "../../lib/fixtures";

const extractor = vi.hoisted(() => ({ extractDocument: vi.fn() }));
vi.mock("../../lib/extract", () => ({ extractDocument: extractor.extractDocument }));

const detect = vi.hoisted(() => ({ throwNotImplemented: false }));
vi.mock("../../lib/detect", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/detect")>();
  return {
    ...real,
    runAudit: (...args: Parameters<typeof real.runAudit>) => {
      if (detect.throwNotImplemented) throw new NotImplemented(3, "runAudit");
      return real.runAudit(...args);
    },
  };
});

import { getStore } from "../../lib/store";
import { getDraft, getSentAt, getThread, listStoredThreads, scopeOf } from "../../lib/platform/inquiries";
import { createUpload, runExtraction } from "../../lib/platform/uploads";
import {
  MANUAL_MESSAGE,
  clearStore,
  expectNoSecrets,
  pdfBytes,
  setupRun,
  spyConsole,
  storeDump,
  stubPortalEnv,
} from "./helpers";

let consoleSpy: ReturnType<typeof spyConsole>;

beforeEach(async () => {
  stubPortalEnv("upload");
  // No LLM credentials: lib/explain drafts from its deterministic template, never the network.
  vi.stubEnv("ANTHROPIC_API_KEY", undefined);
  vi.stubEnv("ANTHROPIC_AUTH_TOKEN", undefined);
  consoleSpy = spyConsole();
  detect.throwNotImplemented = false;
  extractor.extractDocument.mockReset();
  extractor.extractDocument.mockImplementation(async ({ kind, fileName }: { kind: DocKind; fileName: string }) => ({
    ...loadFixture(`extract.${kind}`),
    fileName,
  }));
  await clearStore();
  const lease = await createUpload({ fileName: "lease.pdf", mimeType: "application/pdf", bytes: pdfBytes(), kind: "lease" });
  await runExtraction(lease.id);
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("runPortalJob audit step (DATA_SOURCE=upload, lease on file, extraction mocked)", () => {
  it("NotImplemented from lib/detect ends the job failed extraction_failed with the manual-upload message", async () => {
    detect.throwNotImplemented = true;
    const s = await setupRun({ real: ["ingest", "auditAndDraft"] });
    await s.run();
    const job = await s.reload();
    expect(extractor.extractDocument).toHaveBeenCalled(); // ingest got through
    expect(job.status).toBe("failed");
    expect(job.errorCode).toBe("extraction_failed");
    expect(job.message).toBe(MANUAL_MESSAGE);
    expect(job.draftId).toBeUndefined();
    expect(job.outcome).toBeUndefined();
    expect(s.api.callsOf("deleteAllFiles").length).toBeGreaterThanOrEqual(1);
    expect(s.api.callsOf("endSession").length).toBeGreaterThanOrEqual(1);
    expect(consoleSpy.errorLines()).toContain(`[portal] ${s.job.id} failed extraction_failed`);
    expect(consoleSpy.text()).not.toContain("NotImplemented");
    expect(await getStore().list("draft/")).toEqual([]);
    expectNoSecrets(await storeDump(), "store");
    expectNoSecrets(consoleSpy.text(), "console");
  });

  it("real lib/detect + lib/explain: the job ends done with one stored template draft; nothing approved or sent", async () => {
    const s = await setupRun({ real: ["ingest", "auditAndDraft"] });
    await s.run();
    const job = await s.reload();
    expect(extractor.extractDocument).toHaveBeenCalled();
    expect(job.status).toBe("done");
    expect(job.errorCode).toBeUndefined();
    expect(job.uploadId).toBeTruthy();
    expect(job.extractionSource).toBe("pdf");
    // The extract.* fixtures carry anomalies, so the real audit finds some and ONE draft covers them all.
    expect(job.outcome).toBe("drafted");
    expect(job.findingIds?.length).toBeGreaterThan(0);
    const draftId = job.draftId as string;
    expect(draftId).toBeTruthy();
    const scope = scopeOf("issues");
    const draft = await getDraft(draftId, scope);
    expect(draft).toBeDefined();
    expect(draft?.findingIds).toEqual(job.findingIds);
    expect(draft?.generatedBy).toBe("template");
    expect(await getStore().list("draft/")).toHaveLength(1);
    expect(await getSentAt(draftId, scope)).toBeUndefined();
    expect(await getThread(draftId, scope)).toBeUndefined();
    // Never approved or sent: no approval record and no inquiry thread exists.
    expect(await getStore().list("approval/")).toEqual([]);
    expect(await listStoredThreads()).toEqual([]);
    expect(consoleSpy.errorLines()).toEqual([]);
    expect(s.api.callsOf("deleteAllFiles").length).toBeGreaterThanOrEqual(1);
    expect(s.api.callsOf("endSession").length).toBeGreaterThanOrEqual(1);
    expectNoSecrets(await storeDump(), "store");
    expectNoSecrets(consoleSpy.text(), "console");
  });
});
