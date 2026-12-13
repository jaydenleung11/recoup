// runExtraction logs the error name and a safe error code, never the message.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BadRequest } from "../../lib/errors";

const extractor = vi.hoisted(() => ({ extractDocument: vi.fn() }));
vi.mock("../../lib/extract", () => ({ extractDocument: extractor.extractDocument }));

import { createUpload, runExtraction } from "../../lib/platform/uploads";

const pdf = () => {
  const bytes = new Uint8Array(64);
  bytes.set(new TextEncoder().encode("%PDF-1.4\n"));
  return bytes;
};
const upload = () => createUpload({ fileName: "lease.pdf", mimeType: "application/pdf", bytes: pdf(), kind: "lease" });

let errorSpy: { mock: { calls: unknown[][] } };
const logged = () => errorSpy.mock.calls.map((c: unknown[]) => c.map(String).join(" "));

beforeEach(() => {
  vi.stubEnv("RECOUP_STORE", "memory");
  vi.stubEnv("DATA_SOURCE", "upload");
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  extractor.extractDocument.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("runExtraction failure log", () => {
  it("logs name and a valid code, never the message", async () => {
    extractor.extractDocument.mockRejectedValue(new BadRequest("extraction_unavailable", "SECRET-DOC-TEXT"));
    const job = await upload();
    await runExtraction(job.id);
    expect(logged()).toEqual([`[runExtraction] failed ${job.id} BadRequest extraction_unavailable`]);
    expect(logged().join("\n")).not.toContain("SECRET-DOC-TEXT");
  });

  it("omits a code that fails /^[a-z_]{1,64}$/", async () => {
    extractor.extractDocument.mockRejectedValue(new BadRequest("bad code https://x", "SECRET-DOC-TEXT"));
    const job = await upload();
    await runExtraction(job.id);
    expect(logged()).toEqual([`[runExtraction] failed ${job.id} BadRequest`]);
    expect(logged().join("\n")).not.toMatch(/SECRET-DOC-TEXT|https:/);
  });
});
