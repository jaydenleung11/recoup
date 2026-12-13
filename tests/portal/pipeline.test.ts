// The portal PDF joins the EXISTING upload -> extraction -> audit -> draft path. Lane 3 functions are mocked here.
// Never sends: the mailer and approveAndSend are spied on.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditResult, DocKind, Finding, HousingSnapshot, InquiryDraft, InquiryThread } from "../../lib/contracts";
import { loadFixture } from "../../lib/fixtures";
import { getStore } from "../../lib/store";

const m = vi.hoisted(() => ({
  extractDocument: vi.fn(),
  runAudit: vi.fn(),
  draftInquiry: vi.fn(),
  explainFinding: vi.fn(async () => "explanation"),
  send: vi.fn(async () => ({ messageId: "m", threadId: "t" })),
  getMailer: vi.fn(),
  approveAndSend: vi.fn(),
}));
vi.mock("../../lib/extract", () => ({ extractDocument: m.extractDocument }));
vi.mock("../../lib/detect", () => ({ runAudit: m.runAudit, compareRenewal: vi.fn() }));
vi.mock("../../lib/explain", () => ({ explainFinding: m.explainFinding, draftInquiry: m.draftInquiry }));
vi.mock("../../lib/platform/mailer", () => ({
  getMailer: m.getMailer,
  mailerKind: () => "gmail",
  allowedRecipient: () => true,
  mailtoLink: () => "mailto:demo@example.com",
}));
vi.mock("../../lib/platform/inquiries", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/platform/inquiries")>();
  m.approveAndSend.mockImplementation(real.approveAndSend);
  return { ...real, approveAndSend: m.approveAndSend };
});

import { createUpload, runExtraction } from "../../lib/platform/uploads";
import { getDraft } from "../../lib/platform/inquiries";
import {
  LEASE_FIRST_MESSAGE,
  clearStore,
  expectNoSecrets,
  loadPipeline,
  pdfBytes,
  setupRun,
  spyConsole,
  storeDump,
  stubPortalEnv,
  type CodedError,
} from "./helpers";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const demoAudit = (): AuditResult => loadFixture("demo.audit");
const demoDraft = (): InquiryDraft => loadFixture("demo.draft");
// demo.inquiries has OPEN fixture threads for rent-mismatch and late-fee-on-time ("issues" scope).
const OPEN_IN_FIXTURES = ["f-2026-12-rent-mismatch", "f-2026-12-late-fee-on-time"];
const remainingIds = () => demoAudit().findings.map((f) => f.id).filter((id) => !OPEN_IN_FIXTURES.includes(id));

let consoleSpy: ReturnType<typeof spyConsole>;

beforeEach(async () => {
  stubPortalEnv("fixture");
  vi.stubEnv("DEMO_RECIPIENT", "renter-demo@example.com");
  consoleSpy = spyConsole();
  m.extractDocument.mockReset();
  m.extractDocument.mockImplementation(async ({ kind, fileName }: { kind: DocKind; fileName: string }) => ({
    ...loadFixture(`extract.${kind}`),
    fileName,
  }));
  m.runAudit.mockReset();
  m.runAudit.mockImplementation(() => demoAudit());
  m.draftInquiry.mockReset();
  m.draftInquiry.mockImplementation(async (findings: Finding[]) => ({ ...demoDraft(), findingIds: findings.map((f) => f.id) }));
  m.send.mockClear();
  m.getMailer.mockReset();
  m.getMailer.mockReturnValue({ send: m.send, readThread: vi.fn(async () => []) });
  m.approveAndSend.mockClear();
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function expectNeverSent() {
  expect(m.send).not.toHaveBeenCalled();
  expect(m.approveAndSend).not.toHaveBeenCalled();
}

async function storeThread(t: Partial<InquiryThread> & { id: string; findingIds: string[]; status: InquiryThread["status"] }, scope = "issues") {
  const thread: InquiryThread = { to: "renter-demo@example.com", subject: "s", events: [], ...t };
  await getStore().set(scope ? `thread/${scope}/${t.id}` : `thread/${t.id}`, thread);
}

describe("a good portal PDF reaches the real upload pipeline", () => {
  it("PRIMARY PATH (DATA_SOURCE=upload): extracted from the PDF bytes, job done, origin portal-demo, extractionSource pdf", async () => {
    vi.stubEnv("DATA_SOURCE", "upload");
    const pdf = pdfBytes(700);
    const s = await setupRun({ api: { pdf }, real: ["ingest"] });
    await s.run();
    const job = await s.reload();
    expect(job).toMatchObject({ status: "done", origin: "portal-demo", extractionSource: "pdf", fileName: "invoice-2026-12.pdf" });
    expect(job.uploadId).toMatch(UUID_RE);
    const id = job.uploadId as string;
    expect(await getStore().get(`extracted/${id}`)).toMatchObject({ id, status: "done" });
    expect(await getStore().getBytes(`upload/${id}`)).toEqual(pdf);
    expect(m.extractDocument).toHaveBeenCalledTimes(1);
    expect(m.extractDocument).toHaveBeenCalledWith({ fileName: "invoice-2026-12.pdf", mimeType: "application/pdf", bytes: pdf, kind: "invoice" });
    expectNoSecrets(await storeDump(), "store");
    expectNoSecrets(consoleSpy.text(), "console");
  });

  it("FIXTURE HONESTY (DATA_SOURCE=fixture): extractionSource fixture, extractDocument never called, nothing claims the PDF was read", async () => {
    const s = await setupRun({ real: ["ingest"] });
    await s.run();
    const job = await s.reload();
    expect(job).toMatchObject({ status: "done", origin: "portal-demo", extractionSource: "fixture" });
    expect(job.uploadId).toMatch(UUID_RE);
    expect(await getStore().get(`extracted/${job.uploadId}`)).toMatchObject({ status: "done" });
    expect(m.extractDocument).not.toHaveBeenCalled();
    expect(JSON.stringify(job)).not.toMatch(/"extractionSource":"pdf"/);
  });

  it("ingestPortalPdf (upload mode) returns the upload id and extractionSource pdf", async () => {
    vi.stubEnv("DATA_SOURCE", "upload");
    const { ingestPortalPdf } = await loadPipeline();
    const res = await ingestPortalPdf({ bytes: pdfBytes(), fileName: "invoice-2026-12.pdf" });
    expect(res).toEqual({ uploadId: expect.stringMatching(UUID_RE), extractionSource: "pdf" });
    expect(await getStore().get(`upload-meta/${res.uploadId}`)).toMatchObject({ kind: "invoice", mimeType: "application/pdf" });
  });

  it("ingestPortalPdf (fixture mode) reports extractionSource fixture", async () => {
    const { ingestPortalPdf } = await loadPipeline();
    expect((await ingestPortalPdf({ bytes: pdfBytes(), fileName: "invoice-2026-12.pdf" })).extractionSource).toBe("fixture");
    expect(m.extractDocument).not.toHaveBeenCalled();
  });

  it("ingestPortalPdf throws PortalError extraction_failed when extraction fails", async () => {
    vi.stubEnv("DATA_SOURCE", "upload");
    m.extractDocument.mockRejectedValue(new Error("model refused: tenant John Q at 1 Main St"));
    const { ingestPortalPdf } = await loadPipeline();
    let err: CodedError | undefined;
    try {
      await ingestPortalPdf({ bytes: pdfBytes(), fileName: "invoice-2026-12.pdf" });
    } catch (e) {
      err = e as CodedError;
    }
    expect(err?.code).toBe("extraction_failed");
    expect(err?.message).toBe("extraction_failed");
  });
});

describe("auditAndDraft", () => {
  it("drafts ONE inquiry for all findings not covered by an open thread, saves it, never sends", async () => {
    const { auditAndDraft } = await loadPipeline();
    const res = await auditAndDraft();
    expect(m.runAudit).toHaveBeenCalledTimes(1);
    expect(m.runAudit.mock.calls[0][0]).toEqual(loadFixture("demo.snapshot") satisfies HousingSnapshot);
    expect(m.draftInquiry).toHaveBeenCalledTimes(1);
    const passed = (m.draftInquiry.mock.calls[0][0] as Finding[]).map((f) => f.id);
    expect(passed.sort()).toEqual(remainingIds().sort());
    expect(res.outcome).toBe("drafted");
    if (res.outcome !== "drafted") return;
    expect(res.draftId).toMatch(new RegExp(`^${escapeRe(demoDraft().id)}-[0-9a-f]{8}$`));
    expect([...res.findingIds].sort()).toEqual(remainingIds().sort());
    const saved = await getDraft(res.draftId, "issues");
    expect(saved).toMatchObject({ id: res.draftId, subject: demoDraft().subject });
    expectNeverSent();
    expect(await getStore().list("thread/")).toEqual([]);
    expect(await getStore().list("approval/")).toEqual([]);
  });

  it("two runs give two distinct draft ids", async () => {
    const { auditAndDraft } = await loadPipeline();
    const a = await auditAndDraft();
    const b = await auditAndDraft();
    expect(a.outcome === "drafted" && b.outcome === "drafted" && a.draftId !== b.draftId).toBe(true);
  });

  it("nothing_found (no draft) when every finding is covered by an open thread", async () => {
    await storeThread({ id: "inq-open-rest", findingIds: remainingIds(), status: "awaiting_response" });
    const { auditAndDraft } = await loadPipeline();
    expect(await auditAndDraft()).toEqual({ outcome: "nothing_found" });
    expect(m.draftInquiry).not.toHaveBeenCalled();
    expect(await getStore().list("draft/")).toEqual([]);
    expectNeverSent();
  });

  it("failed, resolved and closed threads do not block a finding", async () => {
    const [a, b, c] = remainingIds();
    await storeThread({ id: "inq-failed", findingIds: [a], status: "failed" });
    await storeThread({ id: "inq-resolved", findingIds: [b], status: "resolved" });
    await storeThread({ id: "inq-closed", findingIds: [c], status: "closed" });
    const { auditAndDraft } = await loadPipeline();
    const res = await auditAndDraft();
    expect(res.outcome).toBe("drafted");
    expect((m.draftInquiry.mock.calls[0][0] as Finding[]).map((f) => f.id).sort()).toEqual([a, b, c].sort());
  });

  it("nothing_found when the audit has no findings", async () => {
    m.runAudit.mockImplementation(() => ({ ...demoAudit(), findings: [] }));
    const { auditAndDraft } = await loadPipeline();
    expect(await auditAndDraft()).toEqual({ outcome: "nothing_found" });
    expect(m.draftInquiry).not.toHaveBeenCalled();
    expectNeverSent();
  });

  it("upload mode with no lease uploaded -> PortalError snapshot_incomplete", async () => {
    vi.stubEnv("DATA_SOURCE", "upload");
    const { auditAndDraft } = await loadPipeline();
    let err: CodedError | undefined;
    try {
      await auditAndDraft();
    } catch (e) {
      err = e as CodedError;
    }
    expect(err?.code).toBe("snapshot_incomplete");
    expect(m.draftInquiry).not.toHaveBeenCalled();
  });
});

describe("runPortalJob end to end with the real pipeline (Lane 3 mocked)", () => {
  it("upload mode, no lease -> failed snapshot_incomplete with the lease-first message, teardown ran", async () => {
    vi.stubEnv("DATA_SOURCE", "upload");
    const s = await setupRun({ real: ["ingest", "auditAndDraft"] });
    await s.run();
    const job = await s.reload();
    expect(job).toMatchObject({ status: "failed", errorCode: "snapshot_incomplete", message: LEASE_FIRST_MESSAGE });
    expect(s.api.callsOf("deleteAllFiles").length).toBeGreaterThanOrEqual(1);
    expect(s.api.callsOf("endSession").length).toBeGreaterThanOrEqual(1);
    expect(consoleSpy.errorLines()).toContain(`[portal] ${s.job.id} failed snapshot_incomplete`);
    expectNeverSent();
  });

  it("upload mode with a lease on file -> done, drafted, draft saved, never sent", async () => {
    vi.stubEnv("DATA_SOURCE", "upload");
    const lease = await createUpload({ fileName: "lease.pdf", mimeType: "application/pdf", bytes: pdfBytes(), kind: "lease" });
    await runExtraction(lease.id);
    const s = await setupRun({ real: ["ingest", "auditAndDraft"] });
    await s.run();
    const job = await s.reload();
    expect(job).toMatchObject({ status: "done", outcome: "drafted", extractionSource: "pdf", origin: "portal-demo" });
    expect(m.draftInquiry).toHaveBeenCalledTimes(1);
    // upload mode: no fixture threads, so every finding is drafted
    expect([...(job.findingIds ?? [])].sort()).toEqual(demoAudit().findings.map((f) => f.id).sort());
    expect(await getDraft(job.draftId as string)).toMatchObject({ id: job.draftId });
    expectNeverSent();
    expectNoSecrets(await storeDump(), "store");
  });
});
