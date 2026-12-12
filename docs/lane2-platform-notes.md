# Lane 2 platform notes

Lane 2 owns `app/api/**`, `netlify/**`, `netlify.toml`, `lib/platform/`, `lib/store.ts`, `lib/http.ts`, `lib/errors.ts`, `lib/fixtures.ts`, `lib/schemas.ts`, the non-snapshot types in `lib/contracts.ts`, `.github/`, `scripts/smoke*.ts` and `scripts/gmail-auth.ts`.

## Store

`getStore()` (`lib/store.ts`) returns the Netlify Blobs store `recoup` when a Blobs context exists, and an in-memory store otherwise. The in-memory store is kept on `globalThis` so it survives dev hot reloads. `RECOUP_STORE=memory` forces memory.

| Key | Value |
|---|---|
| `snapshot/<user>` | `HousingSnapshot` from signed ingest |
| `draft/<id>` | `InquiryDraft` |
| `approval/<id>` | `{ hash, at, to, subject }` |
| `thread/<id>` | `InquiryThread` |
| `entitlement/<user>` | `Entitlement` (Terminal B) |
| `whop/event/<webhookId>` | webhook dedupe (Terminal B) |
| `upload/<id>` | PDF bytes (`setBytes`) |
| `extracted/<id>` | extraction job and result |
| `checkin/<period>` | monthly check-in record |
| `ingest-seen/<sha256(signature)>` | replay markers for signed ingest |

## Signed snapshot ingest (for Lane 3)

`POST /api/snapshot/ingest`, with the raw JSON `HousingSnapshot` as the body.

| Header | Value |
|---|---|
| `x-recoup-timestamp` | Unix seconds |
| `x-recoup-signature` | `signIngest(rawBody, INGEST_SECRET, timestamp)` from `lib/platform/ingest.ts`: `"v1=" + hex(HMAC-SHA256(secret, `${timestamp}.${rawBody}`))` |
| `x-recoup-user` | Optional, default `demo`, matching `[A-Za-z0-9_-]{1,64}` |

- Timestamps are accepted up to 300 s old and up to 60 s in the future.
- Responses:
  - 200 `{ ok: true, stored: true }`
- 409 `replayed`: the same signature was already used. Sign every POST fresh; the `x-recoup-user` header is not signed, so a replay with a swapped user is refused too.
  - 401 `signature_missing`, `invalid_signature` or `stale_timestamp`
  - 413 `payload_too_large` (over 2 MB)
  - 503 `ingest_not_configured`
  - 400 for a body that doesn't match the schema
- A stored snapshot is used only when `DATA_SOURCE` is not `fixture`.

## Inquiry approval (for Lane 1)

Decisions D1 and D2:

- **The inquiry id is the draft id.** `POST /api/inquiries/draft` stores the draft and returns it. When `ALLOW_REAL_RECIPIENTS` isn't `true`, the draft's `to` is already `DEMO_RECIPIENT`, so the renter approves exactly what will be sent.
- **`POST /api/inquiries/:id/approve`** takes `{ to, subject, body }`, the exact text the renter approved, edits included:
  - 404 `draft_not_found` when there's no draft. Fixture thread ids such as `inq-2026-12-rent` have no draft, so call draft first.
  - 400 `recipient_not_allowed` when the recipient isn't `DEMO_RECIPIENT` (or the address is malformed or lists several recipients).
  - It records `approval/<id>` with `sha256([to.trim().toLowerCase(), subject, body])`, then creates the thread with `drafted` and `approved` events.
  - It sends only if the stored hash equals the hash of what is being sent:
    - **Gmail** (all three `GMAIL_*` set): the status becomes `sent`, with `gmailThreadId` set, or `failed` if the send fails.
    - **Mailto** (the default): the status stays `approved`, and nothing is sent. The UI opens a `mailto:` link built from the same `to`, `subject` and `body`, then `PATCH /api/inquiries/:id/status {status:"sent"}`.
  - It's idempotent: the same payload returns the same thread and never sends twice, including on a double-click. A changed payload after a send returns 409 `already_sent`. A changed payload before a send (mailto, still `approved`) re-approves. A `failed` Gmail send is retried when the same payload is approved again.
  - "Sent" is a durable fact on the approval record (`sentAt`), so editing the status can't re-enable sending.
- **`GET /api/inquiries`** returns the stored threads, plus the demo fixture threads in `?fixture=issues` mode; a stored thread wins on id. **`GET /api/inquiries/:id`** works the same way, else 404 `inquiry_not_found`.
- **`PATCH /api/inquiries/:id/status`** takes `{ status, note?, recovered? }`. It persists the change and appends a `status_change` event. `recovered` is integer cents. Once a thread is sent, moving it back to `drafted`, `approved` or `failed` returns 400 `invalid_transition`.

## Error codes

Every error has the body `{ error, code }`.

| Status | Meaning |
|---|---|
| 400 | Bad input: `invalid_json`, `invalid_request`, `invalid_form`, `recipient_not_allowed`, `invalid_user`, `invalid_transition` |
| 401 | Signature failures |
| 402 | `premium_required` (Terminal B gating) |
| 404 | `*_not_found` |
| 409 | `already_sent`, `approval_mismatch` (send guard), `replayed` (ingest) |
| 413 | `payload_too_large` |
| 501 | `not_implemented`, `billing_not_configured` |
| 503 | `*_not_configured` |

## Document extraction (decision D4, wave 2)

1. `POST /api/documents/extract` (multipart `file`, `kind`) returns 202 `{ id, status: "processing" }`. PDF only, 5 MB max.
2. The client polls `GET /api/documents/:id`, which returns `{ id, status: "processing" | "done" | "failed", document?, error? }`.
3. In fixture mode the job is `done` immediately.

The work runs in the Netlify background function `extract-background`.

## Scheduled jobs (decision D3, wave 2)

Neither job ever sends email.

- **`followup`** creates one follow-up draft (`draft/<id>-f1`) and a `followup` event for sent threads with no reply after `FOLLOWUP_MINUTES`. The renter must approve it.
- **`monthly-checkin`** writes `checkin/<period>` for the UI.

## Health

`GET /api/health` returns `{ store: "blobs" | "memory", mailer: "gmail" | "mailto", dataSource }`. It carries no secrets. The smoke script uses it to prove Blobs is live on the deployed site.

## Env vars

These are documented in `.env.example`: `INGEST_SECRET`, `DEMO_RECIPIENT`, `ALLOW_REAL_RECIPIENTS`, `FOLLOWUP_MINUTES`, `RECOUP_STORE`, `PREMIUM_GATING`, and `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`.

## Smoke

- `pnpm smoke` (`SMOKE_BASE_URL` defaults to `http://localhost:3000`). It loads `.env.local` for `INGEST_SECRET` and never prints values.
- When the server's mailer is Gmail, the approve-and-send flow runs only with `SMOKE_ALLOW_SEND=true`.

## Announcements (G8 drafts for the team channel)

- **Lane 3:** Snapshot ingest is ready to sign. Import `signIngest` from `lib/platform/ingest.ts`. POST the raw JSON body with the headers `x-recoup-timestamp` (unix seconds) and `x-recoup-signature = signIngest(body, INGEST_SECRET, ts)`, plus an optional `x-recoup-user`. The window is 300 s. The response is 200 `{ok,stored}`, 401 with a code, or 409 `replayed` if a signature is reused, so sign every request fresh. I'm sharing `INGEST_SECRET` with you privately.
- **Lane 1:**
  - The approve id is the draft id, so call `POST /api/inquiries/draft` first. Fixture thread ids return 404 on approve.
  - Send the exact approved `{to, subject, body}`. 400 `recipient_not_allowed` means the recipient isn't `DEMO_RECIPIENT`. 409 `already_sent` means it was edited after sending.
  - In mailto mode the thread stays `approved`. Open `mailto:` with the same text, then PATCH the status to `sent`.
  - 402 `premium_required` comes from market and renewal when not entitled.
  - Extraction is async: 202 `{id}`, then poll `GET /api/documents/:id`.
- **Everyone:** `lib/platform/` belongs to Lane 2 (CLAUDE.md ownership line updated).
