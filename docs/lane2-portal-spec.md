# Portal-fetch module spec (Lane 2, lane2-portal). Tests and implementation both follow this file.

Brief: ../../prompts/lane2-portal.md (outside the repo). MOCK PORTAL ONLY. String Browser docs: docs.usestring.ai/string-browser.

## Credentials rule
The handoff `url`, `watchUrl` and `cdpUrl` are credentials. They exist only in memory during a run. They never appear in:
the store (any key), console output (log/info/warn/error), thrown error messages, job records, or any response except
`handoffUrl` in the status response while the handoff is open. Same for portal cookies, storage state, passwords.
Tests use sentinel values such as `https://iad.browser.usestring.ai/SECRET-CDP` and scan the whole store + console spies.

## lib/portal/allowlist.ts
- `allowedPortalHost(): string | undefined`: PORTAL_ALLOWED_HOST, else the host of `process.env.URL`, else `DEPLOY_PRIME_URL`'s host. Undefined if none.
- `assertAllowedPortalUrl(raw: string): URL`: throws `PortalError("portal_not_allowed")` unless the URL parses, protocol is
  `https:` (or `http:` only when host is `localhost` / `127.0.0.1`), `url.host === allowedPortalHost()`, and
  `url.pathname` starts with `/api/demo-portal/`. No credentials in the URL (`username`/`password` empty).
- `defaultPortalUrl(): string`: `https://<allowed host>/api/demo-portal/login` (http for localhost).

## lib/portal/errors.ts
- `class PortalError extends Error { code: string }`; `message` is the code only.
- `PORTAL_ERROR_CODES` includes: `portal_not_allowed`, `portal_unavailable` (no STRING_API_KEY), `concurrency_limit`,
  `rate_limited`, `credits_exhausted`, `session_ended`, `handoff_open`, `takeover_in_progress`, `signin_expired`,
  `signin_failed`, `signin_canceled`, `signin_not_verified`, `timeout`, `download_failed`, `unsupported_file_type`,
  `payload_too_large`, `checksum_mismatch`, `extraction_failed`, `snapshot_incomplete`, `portal_error`.

## lib/portal/string-client.ts
`class StringError extends Error { code: string; status: number; retryAfterMs?: number }` (message = code only; never the detail, never a URL).

`class StringClient`, constructor `{ apiKey: string; baseUrl?: string /* default https://browser.usestring.ai */; fetch?: typeof fetch /* default globalThis.fetch */ }`.
Every request sends `Authorization: Bearer <apiKey>`; JSON bodies send `Content-Type: application/json`.
Non-2xx: parse the problem JSON `{code,status,retryAfterMs?}` (fallback code `string_http_<status>`), read
`Retry-After` seconds into retryAfterMs if absent, throw StringError.
- `createSession(body)` -> POST `/v1/sessions` -> `{ id, cdpUrl }` (returns only these two; drops watchUrl).
- `endSession(id)` -> DELETE `/v1/sessions/{id}` (204). 404/409/410 are treated as already ended (no throw).
- `createHandoff(sessionId, { message, timeout }, idempotencyKey)` -> POST `/v1/sessions/{id}/handoffs`, header `Idempotency-Key`. Returns `{ id, state }` (drops url).
- `getHandoff(sessionId, handoffId)` -> GET `/v1/sessions/{id}/handoffs/{hid}` -> `{ id, state, url? }`, state is one of pending|claimed|completed|failed|canceled|expired.
- `completeHandoff(sessionId, handoffId)` -> POST `.../complete` with body `{}`. `cancelHandoff(...)` -> POST `.../cancel` with no body. `409 handoff_ended` is swallowed for both.
- `listFiles(sessionId)` -> GET `/v1/sessions/{id}/files` -> `StringFile[]` from `{files:[...]}`; StringFile = `{ state, path, size?, sha256?, guid?, suggestedFilename? }`.
- `fetchFile(sessionId, path)` -> GET `/v1/sessions/{id}/files?path=<encoded path>` -> `{ bytes: Uint8Array, contentType: string }`. 409 file_in_progress throws StringError with retryAfterMs.
- `deleteAllFiles(sessionId)` -> DELETE `/v1/sessions/{id}/files?all=true`; on 503 retry up to 3 attempts total.
- `getStringClient(): StringClient` reads STRING_API_KEY; throws PortalError("portal_unavailable") when unset.

## lib/portal/session.ts
- `SESSION_OPTIONS = { takeover: true, record: false, recordWindow: false, solve: "off", timeout: "13m", idle: "8m" }` (no keepAlive key).
- `HANDOFF_TIMEOUT = "8m"`; `JOB_DEADLINE_MS = 12 * 60_000`.
- Types `PortalBrowser` / `PortalPage` / `PortalDownload`: the Playwright subset we use:
  - `PortalBrowser { contexts(): { pages(): PortalPage[]; newPage(): Promise<PortalPage> }[]; close(): Promise<void> }`
  - `PortalPage { goto(url: string): Promise<unknown>; locator(sel: string): { count(): Promise<number>; click(): Promise<void> }; waitForEvent(e: "download", o?: { timeout?: number }): Promise<PortalDownload> }`
  - `PortalDownload { suggestedFilename(): string }`
- `connectBrowser(cdpUrl): Promise<PortalBrowser>`: dynamic import of playwright-core `chromium.connectOverCDP`.

## lib/portal/download.ts
- `validatePortalPdf({ bytes, contentType, fileName, expectedSha256? }): { sha256: string }`. Throws PortalError:
  `payload_too_large` if bytes.length > UPLOAD_MAX_BYTES (lib/platform/uploads.ts) or 0;
  `unsupported_file_type` unless contentType (before `;`, lowercase) is `application/pdf`, or is `application/octet-stream` AND fileName ends `.pdf`; also unless bytes start `%PDF-`;
  `checksum_mismatch` if expectedSha256 is given and differs from the computed sha256 hex.
- `waitForDownloadedFile(client, sessionId, { suggestedFilename, knownGuids: Set<string>, sleep, deadline })`: polls listFiles for a file with `state==="completed"`, matching suggestedFilename and a guid not in knownGuids; respects `file_in_progress` retryAfterMs. Throws `download_failed` on canceled/failed or deadline (`timeout`).

## lib/portal/job.ts (store key `portal-job/<uuid>`)
`PortalJob = { id; origin: "portal-demo"; status: PortalJobStatus; createdAt; updatedAt; sessionId?; handoffId?; uploadId?; fileName?; sha256?; draftId?; findingIds?; outcome?: "drafted" | "nothing_found"; extractionSource?: "pdf" | "fixture"; errorCode?; message? }`
`PortalJobStatus = "queued" | "starting" | "awaiting_signin" | "verifying" | "downloading" | "extracting" | "auditing" | "done" | "failed"`.
- `createJob(): Promise<PortalJob>` (status queued), `getJob(id)` (undefined for non-UUID ids), `updateJob(id, patch)`, `activeJob(): Promise<PortalJob|undefined>` (non-terminal and younger than 15 min).
- `claimJob(id)`: queued -> starting; returns false if not queued (a job runs once).
- Failed jobs carry `message` = "We couldn't fetch your invoice from the portal. Please upload it manually." (always mentions manual upload). Exception: `snapshot_incomplete` -> "Upload your lease first, then try again, or upload your invoice manually."

## lib/portal/pipeline.ts
- `ingestPortalPdf({ bytes, fileName }): Promise<{ uploadId; extractionSource }>`: `createUpload({ fileName, mimeType: "application/pdf", bytes, kind: "invoice" })` then `runExtraction(id)` in-process; failed -> PortalError("extraction_failed").
  NotImplemented (Lane 3 real path not landed yet; runExtraction records it as a failed job) anywhere in ingest or auditAndDraft -> job failed `extraction_failed`, message tells the renter to upload manually. Tested with Lane 3 functions left unmocked in DATA_SOURCE=upload. `extractionSource` = `"fixture"` when `isFixtureMode()`, else `"pdf"`.
- `auditAndDraft(): Promise<{ outcome: "drafted"; draftId; findingIds } | { outcome: "nothing_found" }>`: snapshot via `getSnapshotFor(new Request(<site url>))` (fixture mode -> "issues" scope); HttpError 409 snapshot_incomplete -> PortalError("snapshot_incomplete"). runAudit; drop findings covered by `isOpenThread` threads from `listThreads(mode)`; none left -> nothing_found. Else ONE `draftInquiry(remaining, snapshot)`, id `<id>-<8 hex>`, `saveDraft(draft, scopeOf(mode))`. Never calls approveAndSend.

## lib/portal/run.ts
`runPortalJob(jobId, deps?)`; deps (all optional, defaults are the real ones): `{ client, connect, ingest, auditAndDraft, sleep, now, portalUrl }`. Never throws.
1. claimJob, else return. Assert portal URL allowed BEFORE createSession.
2. createSession(SESSION_OPTIONS) -> store sessionId. connect(cdpUrl). page = first page or newPage. goto(portalUrl).
3. createHandoff(sid, { message, timeout: HANDOFF_TIMEOUT }, `portal-${jobId}`); store handoffId; status awaiting_signin.
4. Poll getHandoff every 3 s (via deps.sleep) until a terminal state or JOB_DEADLINE_MS from start (deps.now). No CDP calls while the handoff is open. expired/failed/canceled -> signin_<state>. Deadline -> cancelHandoff, fail `timeout`.
5. completed -> status verifying; goto `<portal origin>/api/demo-portal/invoices`; `locator('[data-testid="portal-logged-in"]').count()` must be > 0 else `signin_not_verified`. completeHandoff (idempotent).
6. status downloading: knownGuids from listFiles; `waitForEvent("download")` while `locator('[data-testid="invoice-download"]').click()`; waitForDownloadedFile; fetchFile; validatePortalPdf (expectedSha256 = listing sha256 if present).
7. status extracting: ingest -> uploadId, extractionSource. status auditing: auditAndDraft. status done with outcome.
8. finally, each step guarded separately: cancelHandoff if it may still be open; browser.close(); deleteAllFiles; endSession. Teardown runs on success, every error and timeout. Failure: status failed, errorCode = PortalError/StringError code (others `portal_error`), console.error logs only `[portal] <jobId> failed <code>`.

## Routes
- `POST /api/portal/start` body `{ portalUrl?: string }` -> 202 `{ jobId, status: "queued" }`. 400 portal_not_allowed (no job created, no String call). 503 portal_unavailable when STRING_API_KEY unset. 409 portal_job_active when activeJob() exists. Triggers `POST ${process.env.URL}/api/background/portal-fetch` with `{ jobId }` (skipped when URL unset). Creates NO String session itself.
- `GET /api/portal/status/[id]` -> 200 `{ job: PortalJob (no sessionId/handoffId), handoffUrl?: string, demo: true }`, header `Cache-Control: no-store`. `handoffUrl` only when job.status is awaiting_signin AND a live getHandoff returns state pending|claimed with a url. 404 portal_job_not_found.
- Demo portal (fake credentials shown on the login page: `demo@recoup.test` / `demo-password`):
  - `GET /api/demo-portal/login` -> 200 HTML form (labelled DEMO). `POST /api/demo-portal/login` (form fields email, password): right creds -> 303 to `/api/demo-portal/invoices` with `Set-Cookie: recoup_demo_portal=1; HttpOnly; Path=/api/demo-portal; SameSite=Lax`; wrong -> 401 HTML.
  - `GET /api/demo-portal/invoices`: no cookie -> 303 to `/api/demo-portal/login`; cookie -> 200 HTML containing `data-testid="portal-logged-in"` and `<a data-testid="invoice-download" href="/api/demo-portal/invoice">`.
  - `GET /api/demo-portal/invoice`: no cookie -> 401; cookie -> 200 `application/pdf`, `Content-Disposition: attachment; filename="invoice-<period>.pdf"`, body starts `%PDF-`, built from fixtures/demo.snapshot.json's latest invoice (lib/portal/demo-pdf.ts `buildDemoInvoicePdf(): Uint8Array`), labelled DEMO DATA.

## Nudge: lib/portal/nudge.ts + netlify/functions/portal-nudge.mts (daily schedule)
`runPortalNudge(now = new Date()): Promise<{ nudged: boolean; period?: string; emailed: boolean }>`: snapshot via getSnapshotFor; due day = day-of-month of the latest invoice's dueDate (or PORTAL_NUDGE_DATE `YYYY-MM-DD` override for demos). Nudge when the next due date is 0–3 days away. Writes `portal-nudge/<YYYY-MM>` `{ period, dueDate, createdAt, channel: "in-app" }` once (idempotent). Email only when PORTAL_NUDGE_EMAIL === "true" AND DEMO_RECIPIENT set, via getMailer().send to DEMO_RECIPIENT. Default: never calls the mailer.

## Background function: netlify/functions/portal-fetch-background.mts
`config = { background: true, path: "/api/background/portal-fetch" }`; body `{ jobId }` -> `runPortalJob(jobId)`.
