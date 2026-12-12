// N7: uploads -> background extraction job. POST /api/documents/extract (202), GET /api/documents/:id (poll).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocKind, ExtractedDocument } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";
import { getStore } from "../../lib/store";
import { POST } from "../../app/api/documents/extract/route";

const extractor = vi.hoisted(() => ({ extractDocument: vi.fn() }));
vi.mock("../../lib/extract", () => ({ extractDocument: extractor.extractDocument }));

import { UPLOAD_MAX_BYTES, createUpload, getExtraction, runExtraction } from "../../lib/platform/uploads";

const PDF_HEAD = "%PDF-1.4\n";
const pdfBytes = (size = 64) => {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode(PDF_HEAD));
  return bytes;
};

const form = (opts: { name?: string; type?: string; bytes?: Uint8Array; kind?: string; omitFile?: boolean } = {}) => {
  const fd = new FormData();
  if (!opts.omitFile) {
    const bytes = opts.bytes ?? pdfBytes();
    fd.set("file", new File([bytes as BlobPart], opts.name ?? "lease.pdf", { type: opts.type ?? "application/pdf" }));
  }
  if (opts.kind !== undefined) fd.set("kind", opts.kind);
  return fd;
};

const upload = (fd: FormData) => POST(new Request("http://test/api/documents/extract", { method: "POST", body: fd }));

// The GET route is built in N7; import it lazily so a missing route fails the tests that need it, not the whole file.
const getDoc = async (id: string) => {
  const routePath = "../../app/api/documents/[id]/route"; // variable: keeps tsc green before the route exists
  const { GET } = (await import(/* @vite-ignore */ routePath)) as {
    GET: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  };
  return GET(new Request(`http://test/api/documents/${id}`), { params: Promise.resolve({ id }) });
};

const clearStore = async () => {
  const store = getStore();
  for (const key of await store.list("")) await store.delete(key);
};

const leaseDoc = (): ExtractedDocument => ({ ...loadFixture("extract.lease"), fileName: "lease.pdf" });

beforeEach(async () => {
  vi.stubEnv("RECOUP_STORE", "memory");
  vi.stubEnv("DATA_SOURCE", "fixture");
  extractor.extractDocument.mockReset();
  extractor.extractDocument.mockResolvedValue(leaseDoc());
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
});

describe("POST /api/documents/extract", () => {
  it("accepts a PDF with 202 and an id", async () => {
    const res = await upload(form({ kind: "lease" }));
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(typeof body.id).toBe("string");
    expect(body.id.length).toBeGreaterThan(0);
  });

  it("returns status processing (live mode: the job is handed to the background function)", async () => {
    vi.stubEnv("DATA_SOURCE", "live");
    extractor.extractDocument.mockReturnValue(new Promise(() => {})); // never settles: processing stays stable
    const res = await upload(form({ kind: "lease" }));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ id: expect.any(String), status: "processing" });
  });

  it("gives every upload its own id", async () => {
    const a = await (await upload(form())).json();
    const b = await (await upload(form())).json();
    expect(a.id).not.toBe(b.id);
  });

  it("stores the PDF bytes at upload/<id>", async () => {
    vi.stubEnv("DATA_SOURCE", "live");
    extractor.extractDocument.mockReturnValue(new Promise(() => {}));
    const bytes = pdfBytes(300);
    const { id } = await (await upload(form({ bytes }))).json();
    expect(await getStore().getBytes(`upload/${id}`)).toEqual(bytes);
  });

  it("rejects a non-PDF with 400 and an ApiError body", async () => {
    const res = await upload(form({ name: "notes.txt", type: "text/plain", bytes: new TextEncoder().encode("hello") }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(typeof body.code).toBe("string");
    expect(typeof body.error).toBe("string");
  });

  it("rejects an image with 400", async () => {
    const res = await upload(form({ name: "scan.png", type: "image/png" }));
    expect(res.status).toBe(400);
  });

  it("rejects a request with no file with 400", async () => {
    expect((await upload(form({ omitFile: true, kind: "lease" }))).status).toBe(400);
  });

  it("rejects an unknown kind with 400", async () => {
    expect((await upload(form({ kind: "passport" }))).status).toBe(400);
  });

  it("rejects a body that is not multipart/form-data with 400", async () => {
    const res = await POST(new Request("http://test/api/documents/extract", { method: "POST", body: "{}" }));
    expect(res.status).toBe(400);
  });

  it("rejects a file over 5 MB with 413 payload_too_large", async () => {
    const res = await upload(form({ bytes: pdfBytes(UPLOAD_MAX_BYTES + 1) }));
    expect(res.status).toBe(413);
    expect((await res.json()).code).toBe("payload_too_large");
  });

  it("accepts a file of exactly 5 MB", async () => {
    const res = await upload(form({ bytes: pdfBytes(UPLOAD_MAX_BYTES) }));
    expect(res.status).toBe(202);
  });

  it("does not store anything for a rejected upload", async () => {
    await upload(form({ name: "notes.txt", type: "text/plain" }));
    await upload(form({ bytes: pdfBytes(UPLOAD_MAX_BYTES + 1) }));
    expect(await getStore().list("upload/")).toEqual([]);
  });
});

describe("GET /api/documents/:id", () => {
  it("returns 404 for an unknown id", async () => {
    const res = await getDoc("does-not-exist");
    expect(res.status).toBe(404);
    expect((await res.json()).code).toMatch(/_not_found$/);
  });

  it("fixture mode: the job is done immediately with the fixture document", async () => {
    const { id } = await (await upload(form({ kind: "lease", name: "lease.pdf" }))).json();
    const res = await getDoc(id);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id, status: "done", document: leaseDoc() });
  });

  it.each<DocKind>(["lease", "invoice", "renewal"])("fixture mode: kind=%s returns the matching fixture", async (kind) => {
    const { id } = await (await upload(form({ kind, name: "doc.pdf" }))).json();
    const body = await (await getDoc(id)).json();
    expect(body.status).toBe("done");
    expect(body.document).toEqual({ ...loadFixture(`extract.${kind}`), fileName: "doc.pdf" });
  });

  it("live mode: reports processing until the background job runs", async () => {
    vi.stubEnv("DATA_SOURCE", "live");
    extractor.extractDocument.mockReturnValue(new Promise(() => {}));
    const { id } = await (await upload(form({ kind: "lease" }))).json();
    const body = await (await getDoc(id)).json();
    expect(body).toEqual({ id, status: "processing" });
  });

  it("live mode: done with the extracted document after runExtraction", async () => {
    vi.stubEnv("DATA_SOURCE", "live");
    const job = await createUpload({ fileName: "lease.pdf", mimeType: "application/pdf", bytes: pdfBytes(), kind: "lease" });
    await runExtraction(job.id);
    const res = await getDoc(job.id);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: job.id, status: "done", document: leaseDoc() });
  });

  it("live mode: failed with an error string when extraction throws", async () => {
    vi.stubEnv("DATA_SOURCE", "live");
    extractor.extractDocument.mockRejectedValue(new Error("model refused"));
    const job = await createUpload({ fileName: "lease.pdf", mimeType: "application/pdf", bytes: pdfBytes(), kind: "lease" });
    await runExtraction(job.id);
    const body = await (await getDoc(job.id)).json();
    expect(body.status).toBe("failed");
    expect(typeof body.error).toBe("string");
    expect(body.document).toBeUndefined();
  });
});

describe("lib/platform/uploads", () => {
  beforeEach(() => {
    vi.stubEnv("DATA_SOURCE", "live");
  });

  it("UPLOAD_MAX_BYTES is 5 MB", () => {
    expect(UPLOAD_MAX_BYTES).toBe(5 * 1024 * 1024);
  });

  it("createUpload stores the bytes and returns a processing job", async () => {
    const bytes = pdfBytes(200);
    const job = await createUpload({ fileName: "inv.pdf", mimeType: "application/pdf", bytes, kind: "invoice" });
    expect(job.status).toBe("processing");
    expect(await getStore().getBytes(`upload/${job.id}`)).toEqual(bytes);
    expect(await getExtraction(job.id)).toMatchObject({ id: job.id, status: "processing" });
  });

  it("getExtraction is undefined for an unknown id", async () => {
    expect(await getExtraction("nope")).toBeUndefined();
  });

  it("runExtraction hands the stored bytes, name, mime and kind to extractDocument", async () => {
    const bytes = pdfBytes(150);
    const job = await createUpload({ fileName: "inv.pdf", mimeType: "application/pdf", bytes, kind: "invoice" });
    await runExtraction(job.id);
    expect(extractor.extractDocument).toHaveBeenCalledTimes(1);
    expect(extractor.extractDocument).toHaveBeenCalledWith({
      fileName: "inv.pdf",
      mimeType: "application/pdf",
      bytes,
      kind: "invoice",
    });
  });

  it("runExtraction records the result at extracted/<id> and returns the done job", async () => {
    const job = await createUpload({ fileName: "lease.pdf", mimeType: "application/pdf", bytes: pdfBytes(), kind: "lease" });
    const done = await runExtraction(job.id);
    expect(done).toEqual({ id: job.id, status: "done", document: leaseDoc() });
    expect(await getStore().get(`extracted/${job.id}`)).toMatchObject({ status: "done" });
    expect(await getExtraction(job.id)).toEqual(done);
  });

  it("runExtraction records a failed job (does not throw) when extraction throws", async () => {
    extractor.extractDocument.mockRejectedValue(new Error("boom"));
    const job = await createUpload({ fileName: "lease.pdf", mimeType: "application/pdf", bytes: pdfBytes(), kind: "lease" });
    const failed = await runExtraction(job.id);
    expect(failed.status).toBe("failed");
    expect(typeof failed.error).toBe("string");
    expect(failed.document).toBeUndefined();
  });
});
