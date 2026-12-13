# Recoup

**Paying rent is automated. Checking it should be too.**

Recoup audits housing charges for renters on **out-of-network leases** (landlords or properties not on Bilt's network). The renter uploads their lease and the landlord's invoices, or fetches the invoice from the landlord portal via String Browser (mock portal only in this build); Claude extracts the terms. Bilt Member MCP data (read-only, through a local bridge script) is optional secondary context such as payment history and rewards; Recoup does not audit or dispute in-network Bilt charges. Deterministic code reconciles expected against actual charges and flags potential billing discrepancies with evidence and a confidence level. Recoup then drafts a polite billing inquiry that the renter edits, approves and sends, and tracks it to resolution. Market intelligence (String) and a lease-renewal comparison sit alongside. Premium ($4.99/mo) is sold through Whop. "Nothing found" is a first-class outcome: a clean bill of health.

Built for eeg/hack @ Bilt (Dec 11-13, 2026). Tracks: Grand Prize, Bilt, Forward Deployed (Peri), Netlify, Whop, String, Consumer (Vert). See [`docs/TRACKS.md`](docs/TRACKS.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Lanes

| Lane                  | Owner | Owns                                                                                                                                                                        | Prompt                                                                           |
| --------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 1 UI + market + pitch | _TBD_ | `app/` (not `app/api`), `components/`, `lib/api.ts`, `lib/market/`, `docs/pitch.md`                                                                                         | [`docs/prompts/lane1-ui-market-pitch.md`](docs/prompts/lane1-ui-market-pitch.md) |
| 2 Platform            | _TBD_ | `app/api/**`, `netlify/functions/`, `lib/store.ts`, `lib/schemas.ts`, `lib/fixtures.ts`, `lib/http.ts`, `lib/errors.ts`, non-snapshot contracts, `netlify.toml`, `.github/` | [`docs/prompts/lane2-platform.md`](docs/prompts/lane2-platform.md)               |
| 3 Intelligence        | _TBD_ | `lib/bilt/`, `lib/detect/`, `lib/extract/`, `lib/explain/`, `fixtures/`, `scripts/bilt-sync.ts`, `docs/bilt-*.md`, `docs/mcp-gaps.md`                                       | [`docs/prompts/lane3-intelligence.md`](docs/prompts/lane3-intelligence.md)       |

Shared: [`docs/prompts/smoke-and-audit.md`](docs/prompts/smoke-and-audit.md) (run at every sync point) and [`docs/prompts/peri-and-demo-checklist.md`](docs/prompts/peri-and-demo-checklist.md) (human checklist).

`lib/contracts.ts` is **frozen**: change it only through a PR plus a ping in the team channel.

## Quickstart

```sh
corepack enable            # or: npm i -g pnpm
pnpm i
cp .env.example .env.local # placeholders only; never commit .env.local
pnpm dev                   # http://localhost:3000
```

Every page and route takes `?fixture=issues` (default, five anomalies, $425) or `?fixture=clean` (clean bill of health), e.g. <http://localhost:3000/dashboard?fixture=clean>.

## Scripts

| Script                         | What                                                                                                  |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `pnpm dev` / `build` / `start` | Next.js                                                                                               |
| `pnpm typecheck`               | `next typegen && tsc --noEmit`                                                                        |
| `pnpm lint`                    | ESLint (Next config)                                                                                  |
| `pnpm test`                    | Vitest                                                                                                |
| `pnpm fixtures:check`          | Fixture integrity: every demo number ties out                                                         |
| `pnpm smoke`                   | Hits every API route in both fixture modes against `SMOKE_BASE_URL` (default `http://localhost:3000`) |
| `pnpm bilt:sync`               | Local Bilt bridge for optional context (Lane 3; stub for now)                                         |
| `pnpm format`                  | Prettier                                                                                              |

## Architecture in one line

Uploaded or portal-fetched lease + invoices (Claude extraction; primary) + Bilt MCP context (local bridge; secondary) -> `HousingSnapshot` -> `runAudit()` (pure, deterministic) -> findings with evidence -> Claude explains and drafts -> renter approves (hash-bound, server-side) -> Gmail or `mailto:` -> `InquiryThread` -> confirmed savings. Side modules: String market report, renewal comparison, Whop Premium entitlement. `DATA_SOURCE=fixture|live|upload` toggles every seam.

## Git workflow

- Branch per task: `lane<N>/<topic>` (e.g. `lane2/blobs-store`). Small commits.
- Merge to `main` hourly via PR. CI runs typecheck, lint, test, build.
- Netlify deploys from `main` only; PRs get deploy previews.
- Before every push: `pnpm typecheck && pnpm lint && pnpm test`.

## Sync points

| When            | What                                                          |
| --------------- | ------------------------------------------------------------- |
| Fri ~22:30      | Scaffold on `main`                                            |
| Sat 13:00       | Real findings reach the UI                                    |
| Sat 19:00       | Full path on fixtures; an inquiry lands in a teammate's inbox |
| Sat 22:00       | Whop sandbox purchase + String comps live                     |
| Sun 02:00       | Feature freeze                                                |
| Sun 02:00-06:00 | Video, Devpost, README                                        |
| Sun 07:00       | Submit (Devpost deadline 08:00, 1h buffer)                    |

## Never do

- Call a Bilt write tool (`make_reservation`, `cancel_dining_reservation`, `book_fitness_class`, `cancel_fitness_classes_booking`, `freeze_bilt_card`, `unfreeze_bilt_card`).
- Commit, log, print or screenshot secrets or tokens. Only `.env.example` is committed.
- Commit real leases, invoices or unredacted account data. Raw dumps go in `.local/` (gitignored).
- Send an email without a renter approval whose hash matches recipient + subject + body. Demo email goes to `DEMO_RECIPIENT` only.
- Let Claude decide what is an anomaly or compute an amount. Detection and money are deterministic code, in integer cents.
- Add percentage or success fees. Monetization is the Whop Premium subscription only.
- Fabricate findings on real data, or show fixture data without the **DEMO DATA** label.

## Publishing the repo

This repo was created locally with no remote. To publish it (run by a human, once):

```sh
# gh repo create recoup --private --source=. --push
```
