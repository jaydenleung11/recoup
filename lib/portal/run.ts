// lib/portal/run.ts (Lane 2, portal-fetch). One portal-fetch run, inside netlify/functions/portal-fetch-background.mts.
// create session -> open the demo portal -> handoff (the renter signs in on String's page) -> poll -> verify the sign-in
// ourselves -> download -> fetch from String's files API -> validate -> upload pipeline -> audit -> ONE draft.
// Teardown (cancel handoff, close CDP, delete files, end session) always runs. Never approves or sends anything.
// The cdpUrl and handoff url live only in local variables here; logs carry only "[portal] <jobId> failed <code>".
import { allowedPortalHost, assertAllowedPortalUrl, defaultPortalUrl, invoicesUrlFor } from "./allowlist";
import { validatePortalPdf, waitForDownloadedFile } from "./download";
import { PortalError, failureMessage } from "./errors";
import { claimJob, getJob, updateJob } from "./job";
import { auditAndDraft as realAuditAndDraft, ingestPortalPdf, type AuditOutcome } from "./pipeline";
import {
  HANDOFF_TIMEOUT,
  JOB_DEADLINE_MS,
  POLL_MS,
  SESSION_OPTIONS,
  connectBrowser,
  type PortalBrowser,
  type PortalPage,
} from "./session";
import { StringError, getStringClient, type StringClient } from "./string-client";

type ClientLike = Pick<
  StringClient,
  | "createSession"
  | "endSession"
  | "createHandoff"
  | "getHandoff"
  | "completeHandoff"
  | "cancelHandoff"
  | "listFiles"
  | "fetchFile"
  | "deleteAllFiles"
>;

export interface RunDeps {
  client?: ClientLike;
  connect?: (cdpUrl: string) => Promise<unknown>;
  ingest?: (i: { bytes: Uint8Array; fileName: string }) => Promise<{ uploadId: string; extractionSource: "pdf" | "fixture" }>;
  auditAndDraft?: () => Promise<AuditOutcome>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  portalUrl?: string;
  /** The host the background request reached (this deployment). */
  host?: string;
}

/** A job written by another instance moments ago can read as missing (Blobs eventual consistency): retry ~27 s. */
export const CLAIM_ATTEMPTS = 10;
export const CLAIM_RETRY_MS = 3000;

const HANDOFF_MESSAGE =
  "DEMO portal: sign in with the demo credentials shown on the page. Recoup never sees your password. Press Done when you are signed in.";
const LOGGED_IN = '[data-testid="portal-logged-in"]';
const DOWNLOAD_LINK = '[data-testid="invoice-download"]';
const TERMINAL_HANDOFF = new Set(["completed", "failed", "canceled", "expired"]);

const codeOf = (err: unknown): string =>
  err instanceof PortalError || err instanceof StringError ? err.code : "portal_error";

async function quietly(fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch {
    // Teardown is best effort per step; one failing step never skips the rest. Nothing is logged: errors can quote URLs.
  }
}

/** Run a queued job to done or failed. Never throws. */
export async function runPortalJob(jobId: string, deps: RunDeps = {}): Promise<void> {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? Date.now;

  try {
    let claimed = false;
    for (let attempt = 1; ; attempt++) {
      if (await claimJob(jobId)) {
        claimed = true;
        break;
      }
      const job = await getJob(jobId);
      if (job) {
        console.warn(`[portal] ${jobId} not claimed: ${job.status}`);
        break;
      }
      if (attempt >= CLAIM_ATTEMPTS) {
        console.warn(`[portal] ${jobId} not claimed: missing`);
        break;
      }
      await sleep(CLAIM_RETRY_MS);
    }
    if (!claimed) return;
  } catch (err) {
    // The error name only: messages can quote URLs.
    console.error(`[portal] ${jobId} claim failed ${err instanceof Error ? err.name : "unknown"}`);
    return;
  }
  const start = now();
  const remaining = () => JOB_DEADLINE_MS - (now() - start);

  let client: ClientLike | undefined;
  let sessionId: string | undefined;
  let handoffId: string | undefined;
  let handoffOpen = false;
  let browser: PortalBrowser | undefined;

  try {
    // MOCK PORTAL ONLY: refuse before any String session exists.
    const allowed = allowedPortalHost(deps.host);
    const portal = assertAllowedPortalUrl(deps.portalUrl ?? defaultPortalUrl(allowed), allowed);
    client = deps.client ?? getStringClient();
    const ingest = deps.ingest ?? ingestPortalPdf;
    const audit = deps.auditAndDraft ?? realAuditAndDraft;

    const session = await client.createSession({ ...SESSION_OPTIONS });
    sessionId = session.id;
    await updateJob(jobId, { sessionId });
    browser = (await (deps.connect ?? connectBrowser)(session.cdpUrl)) as PortalBrowser;
    const context = browser.contexts()[0];
    const page: PortalPage = context.pages()[0] ?? (await context.newPage());
    await page.goto(portal.href);

    // The renter signs in on String's page. No CDP input while the handoff is open: REST polling only.
    const handoff = await client.createHandoff(sessionId, { message: HANDOFF_MESSAGE, timeout: HANDOFF_TIMEOUT }, `portal-${jobId}`);
    handoffId = handoff.id;
    handoffOpen = true;
    await updateJob(jobId, { handoffId, status: "awaiting_signin" });

    let state: string = handoff.state;
    for (;;) {
      const h = await client.getHandoff(sessionId, handoffId);
      state = h.state;
      if (TERMINAL_HANDOFF.has(state)) break;
      if (remaining() < POLL_MS) throw new PortalError("timeout");
      await sleep(POLL_MS);
    }
    handoffOpen = false;
    if (state !== "completed") throw new PortalError(`signin_${state}`);

    // "Done" is the renter's word: check the sign-in ourselves.
    await updateJob(jobId, { status: "verifying" });
    await page.goto(invoicesUrlFor(portal));
    if ((await page.locator(LOGGED_IN).count()) === 0) throw new PortalError("signin_not_verified");
    await client.completeHandoff(sessionId, handoffId);

    await updateJob(jobId, { status: "downloading" });
    const before = await client.listFiles(sessionId);
    const knownGuids = new Set(before.flatMap((f) => (f.guid ? [f.guid] : [])));
    const downloadEvent = page.waitForEvent("download", { timeout: 60_000 });
    downloadEvent.catch(() => {}); // if the click throws, the pending wait must not become an unhandled rejection
    await page.locator(DOWNLOAD_LINK).click();
    const fileName = (await downloadEvent).suggestedFilename();
    const file = await waitForDownloadedFile(client, sessionId, {
      suggestedFilename: fileName,
      knownGuids,
      sleep,
      deadline: Date.now() + Math.max(0, Math.min(remaining(), 120_000)),
    });
    let fetched: { bytes: Uint8Array; contentType: string } | undefined;
    for (let attempt = 1; !fetched; attempt++) {
      try {
        fetched = await client.fetchFile(sessionId, file.path);
      } catch (err) {
        if (!(err instanceof StringError && err.code === "file_in_progress") || attempt >= 10) throw err;
        await sleep(err.retryAfterMs ?? 1000);
      }
    }
    const { sha256 } = validatePortalPdf({ ...fetched, fileName, expectedSha256: file.sha256 });
    await updateJob(jobId, { fileName, sha256, status: "extracting" });

    const { uploadId, extractionSource } = await ingest({ bytes: fetched.bytes, fileName });
    await updateJob(jobId, { uploadId, extractionSource, status: "auditing" });
    const result = await audit();
    await updateJob(jobId, {
      status: "done",
      ...(result.outcome === "drafted"
        ? { outcome: "drafted", draftId: result.draftId, findingIds: result.findingIds }
        : { outcome: "nothing_found" }),
    });
  } catch (err) {
    const code = codeOf(err);
    console.error(`[portal] ${jobId} failed ${code}`);
    await quietly(() => updateJob(jobId, { status: "failed", errorCode: code, message: failureMessage(code) }));
  } finally {
    // No logged-in session survives the run. Files go before the session: kept downloads outlive an ended session.
    const c = client;
    const sid = sessionId;
    if (c && sid && handoffId && handoffOpen) await quietly(() => c.cancelHandoff(sid, handoffId as string));
    if (browser) await quietly(() => (browser as PortalBrowser).close());
    if (c && sid) {
      await quietly(() => c.deleteAllFiles(sid));
      await quietly(() => c.endSession(sid));
    }
  }
}
