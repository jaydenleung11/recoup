// validatePortalPdf and waitForDownloadedFile. The page and the PDF are untrusted: type, magic, size and sha256 are checked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UPLOAD_MAX_BYTES } from "../../lib/platform/uploads";
import { loadDownload, pdfBytes, sha256Hex, stubPortalEnv, type CodedError, type StringFile } from "./helpers";

beforeEach(() => {
  stubPortalEnv();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function rejectsWith(code: string, input: Parameters<Awaited<ReturnType<typeof loadDownload>>["validatePortalPdf"]>[0]) {
  const { validatePortalPdf } = await loadDownload();
  let err: CodedError | undefined;
  try {
    validatePortalPdf(input);
  } catch (e) {
    err = e as CodedError;
  }
  expect(err, `expected ${code}`).toBeInstanceOf(Error);
  expect(err?.code).toBe(code);
  expect(err?.message).toBe(code);
}

describe("validatePortalPdf", () => {
  it("accepts application/pdf and returns the sha256 hex", async () => {
    const { validatePortalPdf } = await loadDownload();
    const bytes = pdfBytes(400);
    expect(validatePortalPdf({ bytes, contentType: "application/pdf", fileName: "invoice-2026-12.pdf" })).toEqual({
      sha256: sha256Hex(bytes),
    });
  });

  it("accepts a content type with parameters and any case", async () => {
    const { validatePortalPdf } = await loadDownload();
    const bytes = pdfBytes();
    expect(validatePortalPdf({ bytes, contentType: "Application/PDF; charset=binary", fileName: "a.pdf" }).sha256).toBe(sha256Hex(bytes));
  });

  it("accepts application/octet-stream when the file name ends .pdf", async () => {
    const { validatePortalPdf } = await loadDownload();
    const bytes = pdfBytes();
    expect(validatePortalPdf({ bytes, contentType: "application/octet-stream", fileName: "invoice-2026-12.pdf" }).sha256).toBe(
      sha256Hex(bytes),
    );
  });

  it("accepts a matching expectedSha256", async () => {
    const { validatePortalPdf } = await loadDownload();
    const bytes = pdfBytes();
    expect(() => validatePortalPdf({ bytes, contentType: "application/pdf", fileName: "a.pdf", expectedSha256: sha256Hex(bytes) })).not.toThrow();
  });

  it("accepts exactly UPLOAD_MAX_BYTES", async () => {
    const { validatePortalPdf } = await loadDownload();
    expect(() => validatePortalPdf({ bytes: pdfBytes(UPLOAD_MAX_BYTES), contentType: "application/pdf", fileName: "a.pdf" })).not.toThrow();
  });

  it("rejects application/octet-stream without a .pdf name", async () => {
    await rejectsWith("unsupported_file_type", { bytes: pdfBytes(), contentType: "application/octet-stream", fileName: "invoice.bin" });
  });

  it.each(["text/html", "image/png", "application/x-pdf-but-not", "", "text/plain; x=application/pdf"])(
    "rejects content type %j even with PDF magic",
    async (contentType) => {
      await rejectsWith("unsupported_file_type", { bytes: pdfBytes(), contentType, fileName: "invoice.pdf" });
    },
  );

  it("rejects bad magic (an HTML page served as application/pdf)", async () => {
    const bytes = new TextEncoder().encode("<html><body>Please sign in</body></html>");
    await rejectsWith("unsupported_file_type", { bytes, contentType: "application/pdf", fileName: "invoice.pdf" });
  });

  it("rejects bad magic with octet-stream + .pdf", async () => {
    const bytes = new TextEncoder().encode("PK\u0003\u0004 not a pdf");
    await rejectsWith("unsupported_file_type", { bytes, contentType: "application/octet-stream", fileName: "invoice.pdf" });
  });

  it("rejects a file over UPLOAD_MAX_BYTES with payload_too_large", async () => {
    await rejectsWith("payload_too_large", { bytes: pdfBytes(UPLOAD_MAX_BYTES + 1), contentType: "application/pdf", fileName: "a.pdf" });
  });

  it("rejects an empty file with payload_too_large", async () => {
    await rejectsWith("payload_too_large", { bytes: new Uint8Array(0), contentType: "application/pdf", fileName: "a.pdf" });
  });

  it("rejects a sha256 mismatch with checksum_mismatch", async () => {
    await rejectsWith("checksum_mismatch", {
      bytes: pdfBytes(),
      contentType: "application/pdf",
      fileName: "a.pdf",
      expectedSha256: "0".repeat(64),
    });
  });
});

describe("waitForDownloadedFile", () => {
  const realSleep = () => new Promise<void>((r) => setTimeout(r, 2));

  it("returns the completed file with the suggested name and a guid not already known", async () => {
    const { waitForDownloadedFile } = await loadDownload();
    const listings: StringFile[][] = [
      [{ state: "completed", path: "downloads/old", guid: "old", suggestedFilename: "invoice-2026-12.pdf" }],
      [
        { state: "completed", path: "downloads/old", guid: "old", suggestedFilename: "invoice-2026-12.pdf" },
        { state: "in_progress", path: "downloads/new", guid: "new", suggestedFilename: "invoice-2026-12.pdf" },
      ],
      [
        { state: "completed", path: "downloads/old", guid: "old", suggestedFilename: "invoice-2026-12.pdf" },
        { state: "completed", path: "downloads/other", guid: "other", suggestedFilename: "receipt.pdf" },
        { state: "completed", path: "downloads/new", guid: "new", suggestedFilename: "invoice-2026-12.pdf", sha256: "a".repeat(64) },
      ],
    ];
    let i = 0;
    const listFiles = vi.fn(async () => listings[Math.min(i++, listings.length - 1)]);
    const file = await waitForDownloadedFile({ listFiles }, "sess-1", {
      suggestedFilename: "invoice-2026-12.pdf",
      knownGuids: new Set(["old"]),
      sleep: vi.fn(realSleep),
      deadline: Date.now() + 5_000,
    });
    expect(file).toMatchObject({ guid: "new", path: "downloads/new", state: "completed" });
    expect(listFiles).toHaveBeenCalledWith("sess-1");
  });

  it.each(["failed", "canceled"])("throws download_failed when the download is %s", async (state) => {
    const { waitForDownloadedFile } = await loadDownload();
    const listFiles = vi.fn(async (): Promise<StringFile[]> => [
      { state, path: "downloads/new", guid: "new", suggestedFilename: "invoice-2026-12.pdf" },
    ]);
    await expect(
      waitForDownloadedFile({ listFiles }, "sess-1", {
        suggestedFilename: "invoice-2026-12.pdf",
        knownGuids: new Set(),
        sleep: vi.fn(realSleep),
        deadline: Date.now() + 5_000,
      }),
    ).rejects.toMatchObject({ code: "download_failed" });
  });

  it("throws timeout at the deadline", async () => {
    const { waitForDownloadedFile } = await loadDownload();
    const listFiles = vi.fn(async (): Promise<StringFile[]> => []);
    await expect(
      waitForDownloadedFile({ listFiles }, "sess-1", {
        suggestedFilename: "invoice-2026-12.pdf",
        knownGuids: new Set(),
        sleep: vi.fn(realSleep),
        deadline: Date.now() + 50,
      }),
    ).rejects.toMatchObject({ code: "timeout" });
  });
});
