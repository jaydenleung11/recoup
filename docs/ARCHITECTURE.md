# Architecture

```mermaid
flowchart TD
  subgraph Laptop["Renter's laptop (localhost:45454)"]
    BR["pnpm bilt:sync bridge<br/>read-only allowlist"]
  end
  BM["Bilt Member MCP<br/>production, read tools only"] --> BR
  BR -- "HMAC-signed POST /api/snapshot/ingest" --> ST[("Netlify Blobs<br/>HousingSnapshot")]
  UP["Upload lease / invoice PDFs<br/>POST /api/documents/extract"] --> EX["Claude extraction<br/>extract-background fn"]
  EX --> ST
  FX["fixtures/ demo + clean"] -. "DATA_SOURCE=fixture" .-> ST
  ST --> AU["runAudit()<br/>pure, deterministic"]
  AU --> UI["Next.js dashboard<br/>findings + evidence"]
  UI --> DR["Claude explain + draft<br/>AI Gateway, grounding check"]
  DR --> AP["Renter approves<br/>hash-bound, server-side"]
  AP --> ML["Gmail send / mailto"]
  ML --> TH["InquiryThread + status"]
  TH --> SV["Confirmed savings, streak"]
  SB["String browser comps"] --> MK["Market report"] --> UI
  WH["Whop checkout + verified webhook"] --> EN["Entitlement: premium"] --> UI
  SC["Scheduled fns: follow-up, monthly check-in"] --> TH
```

## Why the Bilt bridge exists

Bilt's OAuth redirect URIs are `localhost:45454` / `127.0.0.1:45454` only. The hosted Netlify site cannot sign a renter in to the MCP. So `pnpm bilt:sync` runs on a teammate's laptop, signs in (PKCE S256, client `hackathon-connector`, scope `member:account:manage`), calls **read tools only** through the allowlist in `lib/bilt`, normalizes to `HousingSnapshot`, writes `.local/snapshot.json`, and POSTs it to `/api/snapshot/ingest` signed with `INGEST_SECRET`.

## Seams

Every seam is typed in `lib/seams.ts` and backed by fixtures until its owner ships.

| Seam            | Owner  | Signature                                                           | Lives in                                                      |
| --------------- | ------ | ------------------------------------------------------------------- | ------------------------------------------------------------- |
| GetSnapshot     | Lane 2 | `(userId) => Promise<HousingSnapshot>`                              | `lib/http.ts` (`getSnapshotFor`), fed by `lib/bilt` + uploads |
| RunAudit        | Lane 3 | `(snapshot) => AuditResult` (pure)                                  | `lib/detect`                                                  |
| ExplainFinding  | Lane 3 | `(finding, snapshot) => Promise<string>`                            | `lib/explain`                                                 |
| DraftInquiry    | Lane 3 | `(findings, snapshot) => Promise<InquiryDraft>`                     | `lib/explain`                                                 |
| ExtractDocument | Lane 3 | `({fileName, mimeType, bytes, kind}) => Promise<ExtractedDocument>` | `lib/extract`                                                 |
| CompareRenewal  | Lane 3 | `(current, proposed) => RenewalComparison` (pure)                   | `lib/detect`                                                  |
| GetMarketReport | Lane 1 | `(snapshot, proposedRenewalRent?) => Promise<MarketReport>`         | `lib/market`                                                  |
| Mailer          | Lane 2 | `send(m)`, `readThread(id)`                                         | TODO (GmailMailer, MailtoMailer)                              |
| CreateCheckout  | Lane 2 | `(userId) => Promise<CheckoutResponse>`                             | `app/api/billing/checkout`                                    |

## Data-source modes

`DATA_SOURCE=fixture|live|upload` (default `fixture`).

- **fixture**: every seam returns fixture data. The UI shows a **DEMO DATA** banner. `?fixture=issues|clean` (or cookie `recoup_fixture`) picks the story.
- **live**: snapshot comes from the Bilt bridge via ingest.
- **upload**: snapshot comes from extracted lease/invoice PDFs.
  Lane stubs throw `NotImplemented` (HTTP 501 `not_implemented`) outside fixture mode until implemented.

## Netlify features used

Functions (Next route handlers), Blobs (state), scheduled functions (`followup`, `monthly-checkin`), background function (`extract-background`), AI Gateway (Claude, no key in prod), deploy previews.
