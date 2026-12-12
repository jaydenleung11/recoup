Read CLAUDE.md. Run in plan mode on branch `lane2/platform`. Plan first.

# Lane 2: Platform (backend, store, Whop, Gmail, deploy)

You own `app/api/**`, `netlify/functions/`, `lib/store.ts`, `lib/schemas.ts`, `lib/fixtures.ts`, `lib/http.ts`, `lib/errors.ts`, the non-snapshot types in `lib/contracts.ts`, `netlify.toml`, and `.github/`. Do not edit other lanes' directories. Contract changes go through a PR plus a team ping, and `lib/schemas.ts` must stay assignable both ways to `lib/contracts.ts` (the compile-time checks at the bottom of `schemas.ts` enforce it).

## What the scaffold gives you

- Every route in `app/api/**` is a typed stub that returns fixtures, validates with zod, and returns `ApiError` JSON on failure.
- `lib/http.ts`: `ok(schema, data)` (validates output; a drift returns 500 `invalid_response`), `apiError(status, code, message)`, `readJson(req, schema)` and `readForm(req)` (use these instead of `req.json()` / `req.formData()`: a malformed body becomes a 400 `invalid_json` / `invalid_form`, not a 500), `handle(fn)` (maps `BadRequest` -> 400 with its code, ZodError -> 400 `invalid_request` naming the field, `NotImplemented` -> 501; it calls `unstable_rethrow` first so Next.js prerender signals propagate; keep that), and `getSnapshotFor(req)` (the GetSnapshot seam; ignores stored snapshots in fixture mode, including when `DATA_SOURCE` is unset). Webhook and ingest routes must read the raw body with `req.text()` for signature checks.
- `lib/fixtures.ts`: `loadFixture(name)` (zod-parsed), `fixtureMode(req)` (`?fixture=` then cookie `recoup_fixture` then `issues`).
- `lib/store.ts`: `Store` interface + `MemoryStore`.
- Next.js 16 with `cacheComponents` on: a GET handler that reads nothing from the request may be prerendered at build time. Call `await connection()` (from `next/server`) in handlers that must run per request (see `app/api/entitlement/route.ts`). Read `node_modules/next/dist/docs/` before using Next APIs.
- Always check real SDK types in `node_modules` before writing SDK calls.

## Tasks, in order

1. **Deploy early.** `npx netlify-cli login`, then `netlify init` / `netlify link`, then `netlify deploy --prod`. Site name `recoup-eeg` (pick another if taken). Set env with `netlify env:set NAME value` (never committed). Confirm AI Gateway works for Claude after the first prod deploy (Netlify supplies the Anthropic credentials to functions; verify the env var names in Netlify's AI Gateway docs). Link the site so it deploys from `main` only.
2. **Blobs-backed `Store`** (`@netlify/blobs` `getStore`; check `node_modules/@netlify/blobs/dist/main.d.ts`), with `MemoryStore` as the local fallback.
3. **Routes become thin wrappers over the seams.** `GET /api/audit` calls `runAudit` on the stored snapshot; unmet seams fall back to fixtures. `GET /api/dashboard` derives from the audit + stored inquiries. `POST /api/snapshot/ingest` verifies an HMAC-SHA256 of the raw body with `INGEST_SECRET` (constant-time compare), parses with `HousingSnapshotSchema`, and stores it.
4. **Approval.** `POST /api/inquiries/:id/approve` records an approval bound to `sha256(recipient + subject + body)`. Sending refuses if there is no approval or the hash changed. Idempotent. The recipient is forced to `DEMO_RECIPIENT` unless `ALLOW_REAL_RECIPIENTS=true`. Decide and document whether the approve id is the draft id (Lane 1 needs this).
5. **`Mailer`** (`lib/seams.ts`): `MailtoMailer` (default; no send, returns a `mailto:` link / copy text) and `GmailMailer` (`@googleapis/gmail`: send + thread read, refresh token from env). Nothing sends without a matching approval.
6. **Scheduled functions** (`netlify/functions/`, `Config.schedule` from `@netlify/functions`): `followup.ts` sends one follow-up on sent threads with no reply after `FOLLOWUP_MINUTES`; `monthly-checkin.ts` does the monthly Rent Check-in. `extract-background.ts` runs `extractDocument` (Lane 3) on uploaded PDFs stored in Blobs.
7. **Whop sandbox.** `WhopClient` from `@whop/sdk` with the sandbox environment (`WhopEnvironment.Sandbox` in `dist/cjs/environments.d.ts`). `POST /api/billing/checkout` calls `client.checkoutConfigurations.create(...)` for `WHOP_PREMIUM_PLAN_ID` and returns its `purchase_url` as `purchaseUrl`. `POST /api/whop/webhook` verifies with `unwrapWebhook(await req.text(), { headers, key: WHOP_WEBHOOK_SECRET })` from `@whop/sdk/helpers` (raw body, never `req.json()`), handles membership events (`membership.activated`, `membership.deactivated`, `membership.went_valid`, `membership.went_invalid`) and `payment.succeeded` idempotently (dedupe on the `webhook-id` header), and writes the stored `Entitlement`. Premium routes (`/api/market`, `/api/renewal`) return a 402 `ApiError` when not entitled, bypassed in fixture demo mode. Grant entitlements only from verified webhooks. **No percentage or success fees anywhere.**
8. **Extend `scripts/smoke.ts`** for every new behavior (approval hash mismatch refused, DEMO_RECIPIENT forced, webhook signature rejected, 402 gating).

## Done when

`pnpm typecheck && pnpm lint && pnpm test && pnpm build` pass, `pnpm smoke` passes against `pnpm dev` and against the deployed site (`SMOKE_BASE_URL=https://<site>.netlify.app pnpm smoke`), and the PR template checklist is filled in.
