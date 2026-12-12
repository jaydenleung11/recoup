# Recoup: Devpost submission draft

Draft written Sat 2026-12-12. Source of truth for status is `docs/PRD.md`. Anything marked **[TODO]** or **[PLANNED]** must be finished, or cut from the text, before submitting. Do not describe a [PLANNED] item as working. All dollar figures from the demo are **demo data** (fixtures), not a real account.

Submit by 07:00 Sunday (Devpost deadline 08:00).

## Name

Recoup

## Tagline

Paying rent is automated. Checking it should be too.

## Tracks entered

Grand, Bilt, Peri (Forward Deployed), Netlify, Whop, String, Consumer (Vert).

## Elevator pitch (one line)

Recoup reads your lease and rent invoices, flags potential billing discrepancies with evidence, drafts the inquiry for you to approve, and tracks it to resolution.

## What it does

Renters pay rent every month, usually on autopay, and almost never check the invoice against the lease. Recoup does that check.

1. It gathers housing data from the Bilt Member MCP (read-only, through a local bridge) and from uploaded lease and invoice PDFs.
2. Deterministic code reconciles expected against actual charges. Expected is rent plus fees plus utilities minus concessions; the difference is the potential discrepancy. Six rules run: rent mismatch, duplicate charge, late fee on an on-time payment, unexplained fee, missing concession, utility anomaly.
3. Each finding shows evidence side by side (the lease clause against the invoice line) with a confidence level. Medium and low items are flagged for review, never called invalid.
4. Claude explains the finding and drafts a polite billing inquiry in the renter's voice. The renter edits it, approves it, and only then does it send.
5. The inquiry becomes a tracked thread, and confirmed savings feed a streak, a Rent Score and a share card.
6. If nothing is wrong, Recoup says so: a clean bill of health is a first-class result.

Demo data (labeled DEMO DATA in the app): a December invoice of $3,100 against an expected $2,675 gives $425 of potential overcharges across five findings (rent line $100 above the lease, a duplicate $50 amenity fee, a $50 late fee on an on-time payment, a $45 administrative fee not in the lease, and a $180 water spike flagged low confidence). The clean fixture shows all six checks passed and a Rent Score of 100.

Monetization: free audit; Recoup Premium at $4.99 per month (monitoring, market intelligence, renewal comparison) through Whop. There are no percentage or success fees.

## How we built it

- **Next.js 16 (App Router) + TypeScript** on **Netlify**.
- **Netlify Functions** serve every API route. **Netlify Blobs** hold snapshots, drafts, approvals, threads and entitlements, with an in-memory fallback locally (built and tested).
- **Scheduled functions** (`followup`, `monthly-checkin`) and a **background function** (`extract-background`) are registered. **[PLANNED]** Their logic is still a stub at the time of writing; confirm before claiming it on camera.
- **Netlify AI Gateway** gives Claude access with no API key in code. **[TODO]** Needs the first production deploy to verify.
- **Bilt Member MCP, read-only.** An allowlist in code blocks every write tool. Bilt sign-in only allows `localhost:45454` redirects, so a hosted site cannot sign in. Instead `pnpm bilt:sync` runs on a renter's laptop and posts a signed snapshot to the site. The signed ingest endpoint is built and verified (HMAC, replay protection, 5-minute window). **[PLANNED]** The bridge itself and the tool allowlist are not finished; see `docs/bilt-tools.md`.
- **Deterministic detection.** The detectors are pure functions on integer cents. Claude never decides what is an anomaly and never computes an amount. Built and tested against golden fixtures.
- **Claude for extraction, explanation and drafting only.** Extraction output is validated with zod and document text is treated as untrusted data (an injection test is included). Every dollar amount and date in generated text must appear in the evidence; one retry, then a deterministic template. Verified in tests with a fake client; **[TODO]** a live run against the AI Gateway.
- **Hash-bound approval.** The server stores a SHA-256 of recipient + subject + body when the renter approves. Sending refuses if the hash does not match, so editing after approval blocks the send. Approval is idempotent and single-flight. Demo email goes only to a configured demo recipient. Built and verified with adversarial probes; Gmail send is mocked in tests and **[TODO]** not yet sent live. A `mailto:` fallback is the default.
- **Whop sandbox.** Checkout configuration, a verified and idempotent membership webhook, and entitlement gating (402 on market and renewal for non-Premium) are built and tested. **[TODO]** The sandbox purchase on a deployed site has not happened yet.
- **String** for market comps. **[PLANNED]** Currently returns labeled fixture data only.

## Challenges

- **Hosted OAuth versus localhost-only redirects.** The Bilt MCP only accepts localhost callbacks, so we built a local bridge plus a signed ingest instead of a hosted sign-in.
- **Keeping an LLM out of the math.** Money and anomaly decisions are code; the model only explains and drafts, and is checked against the evidence.
- **Making "send" safe.** We went through repeated review rounds on resend after a status edit, concurrent double sends, and a delivered email whose bookkeeping failed. Each became a test.
- **Being honest with demo data.** Fixtures are labeled, market data shows its source, and we never fabricate findings on a real account. If the real account is clean, the app shows the clean state.

## Accomplishments we are proud of

- Detection that reproduces golden fixtures exactly, including a clean case.
- A send path where nothing leaves without a matching approval.
- A read-only guard on a production MCP with real accounts.

## What we learned

Trust is the product. Showing the lease clause next to the invoice line, and saying "potential discrepancy, please clarify", matters more than a clever model.

## What's next

- Finish the Bilt bridge and fill in "what's missing from the MCP" with evidence.
- Upload-mode snapshots from extracted PDFs, and live extraction through the AI Gateway.
- Live String comps, Gmail reply tracking and follow-up threading, monthly Rent Check-in.
- Lease renewal comparison in the UI.
- Move off sandbox once Whop confirms eligibility.

## Per-track answers

### Grand Prize

Whole path works on one flow: audit, evidence, draft, approve, send, thread, savings. **[TODO]** Confirm the full path on the deployed site before submitting.

### Bilt

- Real member problem: autopay is "set and forget"; Recoup makes it "set and verified".
- How much works end to end: read-only MCP guard and signed ingest are built; the live pull is **[PLANNED]**, pending a teammate sign-in on their own machine.
- Would Bilt build it: Bilt already sits on the rent payment, and Bill Check is the missing trust layer.
- **What's missing from the MCP: [TODO]** fill from `docs/mcp-gaps.md` once tools are enumerated. Hypotheses to confirm or drop: invoice line items, lease text and clauses, per-building fee schedule, a way to message the property manager, per-charge posting dates, hosted-app OAuth, a Checkout path for member accounts.
- Question for Bilt staff: does an MCP-only project (no Checkout) fully qualify?

### Peri (Forward Deployed)

- Business name: **[TODO]**
- Person and role: **[TODO]**
- Evidence (quote, photo, screenshot or short video, with permission): **[TODO]**
- What we learned about how billing inquiries should be formatted: **[TODO]**

### Netlify

Functions, Blobs, scheduled and background functions, AI Gateway, deploy previews. Say each on camera, and only those that are verified at submission time (see the markers above).

### Whop

- **Who is it for?** Renters who pay rent every month but never audit the invoice.
- **What does it do?** Reads the lease and invoices, flags potential billing discrepancies with evidence, drafts the inquiry, and tracks it.
- **How does it make money on Whop?** Free audit; a $4.99 per month Premium membership (monitoring, market intelligence, renewal comparison) sold through Whop checkout. Premium is unlocked only by a verified, idempotent webhook. Sandbox only. No percentage or success fees.
- Integration depth: checkout configuration, membership webhooks, entitlement gating. **[TODO]** sandbox purchase evidence.

### String

String's browser pulls comparable rental listings into a market report that sits apart from billing findings ("above-market rent is not a billing error"). **[PLANNED]** Live comps. Until then the report is labeled `fixture`. Record which target sites worked and which returned 403.

### Consumer (Vert)

Retention loop: invoice posts, Rent Check-in, findings or a clean bill of health, inquiry, confirmed savings in the savings jar, streak grows, share card, next invoice. **[PLANNED]** The streak, Rent Score and share card in the UI; the data side (demo Rent Score 72, streak 4 months) is in the fixtures.

## Built with

Next.js, TypeScript, Tailwind, shadcn/ui, Recharts, Framer Motion, Netlify (Functions, Blobs, Scheduled and Background Functions, AI Gateway), Claude (Anthropic SDK), Bilt Member MCP, Whop SDK, String, Gmail API, zod, Vitest, pnpm.

## Links

- Repo: **[TODO]**
- Deployed site: **[TODO]**
- Video: **[TODO]**

---

# 3-minute video script

Follows the shot list in `docs/prompts/peri-and-demo-checklist.md`. Every beat needs the feature to be Built on the deployed site at recording time; the note under each beat says what to do if it is not. Fixture screens must show the DEMO DATA banner. Blur anything from a real Bilt account. Show nothing secret. Whop shows TEST MODE.

| Time | Screen | Narration |
|---|---|---|
| 0:00-0:20 | Peri evidence (quote or photo), then the app landing page. | "Rent is automated, but nobody checks it. [Name, role at business] told us [TODO: one real quote about billing questions]. Recoup is the check: paying rent is automated, checking it should be too." |
| 0:20-0:40 | Terminal running `pnpm bilt:sync` (blurred), then the upload screen with an invoice PDF. | "Recoup reads rent, lease and autopay from the Bilt MCP, read-only, through a script on the renter's laptop, because Bilt sign-in only allows localhost. You can also upload a lease and invoice." *If the bridge or upload is not working, show the signed ingest and say what is live.* |
| 0:40-1:00 | Reconciliation view: expected against actual. | "Plain code, not AI, works out what December should cost: rent plus fees plus utilities minus concessions. Expected $2,675, charged $3,100. The AI never touches the math." *Demo data.* |
| 1:00-1:30 | Dashboard reveals $425 and five findings; Rent Score 72. | "Five potential discrepancies, $425 in all: rent $100 over the lease, a duplicate amenity fee, a late fee on an on-time payment, an unlisted admin fee, and a water spike we flag with low confidence. This is demo data." |
| 1:30-1:55 | One finding open: lease Section 3.1 beside the invoice line, confidence badge. | "Every finding shows its evidence: the lease says $2,500, the invoice says $2,600. High confidence for clear mismatches; vague ones are flagged for review, never called wrong." |
| 1:55-2:15 | Draft inquiry, edit, confirm screen, approve, thread appears; show the email arriving. | "Claude drafts a polite inquiry in the renter's voice. Nothing sends until the renter approves, and the server checks the approval matches the exact recipient, subject and body. In the demo it only goes to our demo inbox." *If Gmail is not live, show the mailto path and say so.* |
| 2:15-2:30 | Market page with `source` label. | "Separately from billing, String comps show how the rent compares to the market. Above-market rent is not a billing error, so it is never a finding." *If comps are fixture, say "sample data".* |
| 2:30-2:45 | Upgrade: 402 on market, Whop sandbox checkout (TEST MODE), then unlocked. | "Premium is $4.99 a month through Whop. Checkout is created by our API, and a verified webhook unlocks the account. No success fees." *Only show the unlock if the sandbox purchase worked.* |
| 2:45-3:00 | Streak and share card; "what's missing from the MCP" slide; closing title. | "Recoup turns this into a monthly habit: a streak, a Rent Score, a share card. For Bilt, here is what the MCP is missing for this to work natively [TODO: from docs/mcp-gaps.md]. Paying rent is automated. Checking it should be too." |

## Recording checklist

- [ ] Every claim in the narration is Built at recording time (re-check `docs/PRD.md`).
- [ ] DEMO DATA banner visible on all fixture screens; real-account data blurred.
- [ ] No tokens, secrets, real names, addresses or emails on screen.
- [ ] Only `DEMO_RECIPIENT` receives email; Whop in sandbox with TEST MODE visible.
- [ ] Backup video recorded in case the live path fails.
- [ ] Under 3:00.
