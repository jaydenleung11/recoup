// NOT-IMPLEMENTED in auditAndDraft: extraction is mocked (so ingest succeeds) but lib/detect and lib/explain are the real
// Lane 3 stubs, which throw NotImplemented outside fixture mode. The job must end failed extraction_failed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocKind } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";

const extractor = vi.hoisted(() => ({ extractDocument: vi.fn() }));
vi.mock("../../lib/extract", () => ({ extractDocument: extractor.extractDocument }));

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
  consoleSpy = spyConsole();
  extractor.extractDocument.mockReset();
  extractor.extractDocument.mockImplementation(async ({ kind, fileName }: { kind: DocKind; fileName: string }) => ({
    ...loadFixture(`extract.${kind}`),
    fileName,
  }));
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("runPortalJob with real lib/detect + lib/explain stubs (DATA_SOURCE=upload, lease on file)", () => {
  it("NotImplemented in the audit ends the job failed extraction_failed with the manual-upload message", async () => {
    const lease = await createUpload({ fileName: "lease.pdf", mimeType: "application/pdf", bytes: pdfBytes(), kind: "lease" });
    await runExtraction(lease.id);
    const s = await setupRun({ real: ["ingest", "auditAndDraft"] });
    await s.run();
    const job = await s.reload();
    expect(extractor.extractDocument).toHaveBeenCalled(); // ingest got through
    expect(job.status).toBe("failed");
    expect(job.errorCode).toBe("extraction_failed");
    expect(job.message).toBe(MANUAL_MESSAGE);
    expect(s.api.callsOf("deleteAllFiles").length).toBeGreaterThanOrEqual(1);
    expect(s.api.callsOf("endSession").length).toBeGreaterThanOrEqual(1);
    expect(consoleSpy.errorLines()).toContain(`[portal] ${s.job.id} failed extraction_failed`);
    expectNoSecrets(await storeDump(), "store");
    expectNoSecrets(consoleSpy.text(), "console");
  });
});
