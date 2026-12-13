# Recoup · December 2026 audit

The `Frontend` update builds on the original v0 template at `ba3f2a6`. It keeps the bridge artwork, black canvas, pink highlights, Instrument Sans and JetBrains Mono. This change covers the public walkthrough, signed-in renter flow and upload feedback. The API, fixture records, entitlement checks, sign-in gate and delivery service are unchanged.

## Try the interactive agent simulation

Open `/#agent` or choose **How it works**. Scroll through the four steps in either direction or use the buttons. On shorter screens, use the step buttons. The motion control in the header turns off animations and the pinned section. The page also respects the system’s reduced-motion preference.

1. **Scan** shows all seven December charges. This simulation explores the rent and late fee checks. The full sample audit below it still has five findings.
2. **Rent** compares the billed amount with Section 3.1. Move the slider from $2,600 to $2,500 to clear the $100 difference.
3. **Payment** checks Section 5.1. December 5 is the last day of the grace period. Choose December 6 to clear the $50 late fee finding.
4. **Draft** updates with both inputs. The original values produce a $150 question. When both checks clear, no draft appears. **Start over** restores the original inputs.

At `/#features`, hover or focus any charge to highlight its share of the $425 total. Select it to inspect its evidence in the full sample audit.

## Replay the $100 case

1. Open `/` and choose **Inspect the $100 difference**. Either amount also opens the comparison in `/#demo`. To start with the simulated statement retrieval, choose **Run a sample audit** on the homepage or **Replay** within the walkthrough.
2. Expand the invoice and lease rows. The invoice shows $2,600. Section 3.1 on page 2 says “Monthly base rent shall be $2,500 through December 2026.” The potential difference is $100.
3. Select **See charge history**. Switch to November, then select December. December shows $2,675 expected and $3,100 billed. Base rent accounts for $100 of the $425 flagged for review. The $180 in confirmed savings came from a different, resolved inquiry.
4. Select **Base rent** in the December list and choose **Draft inquiry**. The editable message asks the sample manager for clarification or correction. **View evidence** returns to the source rows. The public simulation ends at review and cannot send email.
5. Select **Clean invoice** and then **Audit result** (**Result** on phones). Both totals are $2,676. The clean snapshot bills $101 for water. No draft action appears. Returning to the flagged scenario starts a fresh case.

With standard motion, choose **Run a sample audit**, **Play** or **Replay** to watch the simulated cursor select December. The PDF opens, the highlighted rent row moves into the comparison and the lease excerpt appears. The chart draws both series, then the draft types itself. Focus the message to edit the complete text immediately. Pause stops the walkthrough at the current step. Selecting a step, interacting with the document or using the keyboard returns control to the renter. With reduced motion enabled, Replay shows the completed invoice frame and the four step buttons change frames immediately.

The **What we check** list at `/#features` opens the evidence for any of the five December findings, including the duplicate amenity fee.

## Verify the app

**Open the demo app** leads to `/dashboard?fixture=issues`. If the sign-in gate appears, use the prefilled demo account. The clean equivalent is `/dashboard?fixture=clean`.

| Action | Route and outcome |
| --- | --- |
| Open Base rent | `/findings/f-2026-12-rent-mismatch?fixture=issues` shows the same $100 finding. |
| Choose View inquiry | `/inquiries/inq-2026-12-rent?fixture=issues` already awaits a reply. A second draft would duplicate the renter’s question. |
| Check the duplicate guard | `/inquiries/new?findings=f-2026-12-rent-mismatch&fixture=issues` receives the expected HTTP 409 and offers the same thread. |
| Open the repeated amenity fee | `/findings/f-2026-12-duplicate-charge?fixture=issues` has two $50 entries and one $50 fee in Section 4.2. |
| Choose Draft inquiry | `/inquiries/new?findings=f-2026-12-duplicate-charge&fixture=issues` opens the editor. Replace the name placeholder, edit the subject or message and check **View evidence**. |
| Check confirmation | The first **Approve and send** opens a confirmation. Choose **Keep editing** or press Escape. The edits and focus return to the form. Stop here for a send-free test. |
| Check file feedback | On `/settings?fixture=issues`, choose Invoice and select `fixtures/pdf/demo-invoice-2026-12.pdf`. Review the file details and extracted lines. Clear the result or replace the PDF. The picker mirrors the server’s PDF-only 5 MB limit. |

The preview uses fixture data and `DEMO_RECIPIENT=manager@demo-property.example` for the fictional destination. Without this setting, the server’s default non-deliverable placeholder appears in signed-in drafts.

## Trace the evidence

The fixture IDs provide the graph edges. The same finding determines the comparison and draft. A separate signed-in lookup determines whether an existing conversation takes priority.

```mermaid
flowchart LR
  I["inv-2026-12-rent<br/>$2,600"] -->|lineId| F["f-2026-12-rent-mismatch<br/>+$100"]
  L["demo-lease.pdf<br/>Section 3.1 · p. 2 · $2,500"] -->|leaseRef| F
  F -->|part of| M["December · $425 to review"]
  F -->|sample findingIds| D["draft-2026-12-rent"]
  F -->|app findingIds| T["inq-2026-12-rent"]
  D --> R["Local review only"]
  T --> V["View inquiry"]
```

- `fixtures/demo.snapshot.json` supplies the statement filename and invoice lines. `fixtures/demo.audit.json` supplies evidence, clause text and potential amounts. Only the additional amenity line is counted.
- `fixtures/demo.dashboard.json` and its clean counterpart supply four monthly comparisons. The app reads its own live API responses. Both screens use the same Recharts component and keyboard-selectable months.
- `fixtures/demo.draft.json` supplies the rent email. The four other public drafts use local, charge-specific wording. Public edits are keyed by finding and reset on a scenario change or replay.
- `tests/walkthrough.test.ts` verifies the two totals, charge-to-finding links, draft linkage, playback and reset behavior. The signed-in approval boundary stays on the server.

## Reference choices

| Source | Visible effect or check |
| --- | --- |
| Graph Engineering and Loop Engineering | Trace records by ID, verify the individual transitions and check the final behavior independently in Chromium. |
| Taste and UI UX Pro Max | Use statement typography, fine rules, right-aligned values, large touch targets and a phone layout with both rent amounts visible. |
| Bklit UI | Show the selected month’s values directly and preserve mouse, touch, keyboard and table access. |
| Kokonut UI | Show file name, size, extraction status and an accessible clear action. |
| Gate Inbox | Put the selected charge and decision together. Keep evidence within reach while editing and make confirmation a separate action. |
| Agent Skills and Skills | Derive evidence from the active selection, isolate the simulation from the API, and check rendered states using accessible controls. |
| Chrome DevTools MCP | Inspect viewport geometry, keyboard focus, browser errors and network requests. |

## Checks

The review build used Node 24, pnpm and headless Chromium. Run `pnpm install --frozen-lockfile`, then `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`. Run `pnpm start` to serve it. The accompanying review gallery compares the live Netlify homepage and the original branch’s app screens with the new local production build.

| Check | Result |
| --- | --- |
| Lint, type check and production build | Passed. Next.js generated all 26 pages. |
| Automated tests | All 742 passed across 33 files, including nine walkthrough tests and three simulation tests. |
| Agent simulation at 390 and 1440 px | Passed. Checked forward and reverse scrolling, slider and date changes, motion controls, the draft and no-draft results, and the charge breakdown. The simulation fit all 18 viewport sizes tested. |
| Public walkthrough at 390 and 1440 px | Passed with standard and reduced motion. Verified keyboard focus, source amounts, month selection, all five drafts, clean results, pause and reset. The browser recorded only same-origin GET requests for pages and assets. No API calls or console errors occurred. |
| Signed-in app at both widths | Passed with the demo account. Verified the open rent inquiry, edited the amenity draft, canceled by keyboard, checked retained edits and focus, and uploaded the sample PDF. Opening the duplicate rent draft URL directly returned the expected 409 and showed the existing inquiry link. |
| Responsive layout | The final homepage sweep at 25 widths from 320 to 1728 px found no horizontal overflow. The signed-in flow also fit both target widths. |

The tests cover fictional records only. No live resident portal, outbound email delivery, real document extraction, payment or external account was exercised. The final confirmation was canceled intentionally.
