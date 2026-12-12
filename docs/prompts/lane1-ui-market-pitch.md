Read CLAUDE.md. Run in plan mode on branch `lane1/ui`. Plan first.

# Lane 1: UI + market + pitch

You own `app/` (except `app/api`), `components/`, `lib/api.ts`, `lib/market/`, `docs/pitch.md`, and the backup video. Do not edit other lanes' directories; if you need a contract or route change, open a PR description note and ping the team.

## Ground rules

- Build against the stub routes and fixtures only. **Never import `lib/bilt`** (or any server-only lane code) from UI code. All data goes through `lib/api.ts`.
- Business logic stays out of components: no money math in the UI beyond formatting (`formatMoney` in `lib/api.ts`). Amounts come from the API in integer cents.
- Every screen supports `?fixture=issues|clean`, has loading, error and empty states, and works on mobile.
- Fixture data always shows the persistent **DEMO DATA** banner (`components/app-shell.tsx`). Market data always shows its `source` (`string` or `fixture`).
- Use the **frontend-design** skill. The look is clean consumer fintech: distinctive, not a default template. Recharts for charts, Framer Motion for motion.

## What the scaffold gives you

- Next.js 16 App Router with `cacheComponents` on. Read `node_modules/next/dist/docs/` before using Next APIs. Client components that call `useSearchParams` must render inside a `<Suspense>` (the root layout already wraps `AppShell` and pages in one).
- shadcn/ui in the **base-nova** style, built on Base UI (not Radix): there is no `asChild`. To make a link look like a button use `<Link className={buttonVariants()} ...>`, or Base UI's `render` prop.
- Installed components: button, card, badge, tabs, dialog, sheet, table, progress, skeleton, sonner, tooltip, separator, input, textarea, switch.
- Stub pages under `app/` render raw JSON via `components/json-view.tsx` and `components/use-api.ts`. Replace them freely.
- `lib/api.ts`: one typed function per route, each forwarding `?fixture=`.

## Demo story (fixtures; all numbers tie out)

December: expected $2,675, actual $3,100, potential overcharges **$425** across five findings (rent +$100 high, duplicate amenity +$50 high, late fee on time +$50 high, admin fee +$45 medium, water spike +$180 low). Confirmed savings **$180**, active inquiries **2**, Rent Score 72, streak 4 months. Market: rent $2,500, comp median $2,350, proposed renewal $2,700, **14.9%** over median, **$4,200/yr**. Renewal: $2,575 to $2,800/month, **$2,700/yr** increase. Clean state: no findings, all six checks passed, Rent Score 100.

## Screens

1. **Connect / upload / demo**: connect Bilt (explain that sign-in runs on a laptop via `pnpm bilt:sync`), upload lease + invoice PDFs (`api.extractDocument`), or "Use demo data". Persistent DEMO DATA banner.
2. **Dashboard**: monthly rent, expected, actual, potential overcharges, confirmed savings, active inquiries, upcoming payment date, trend chart (expected vs actual by month).
3. **Finding detail**: explainable evidence side by side (lease clause excerpt vs invoice line, calculated difference), confidence badge, actions View evidence / Draft inquiry / Dismiss, and the copy "Review any amendments before contacting management". Low-confidence and unexplained items read as "flagged for review", never "invalid".
4. **Clean state**: "Clean bill of health" listing what was checked (`audit.checked`), treated as a win.
5. **Inquiry review**: `api.draftInquiry(findingIds)` -> editable recipient, subject and body -> "Approve and send" with a confirm step that shows exactly what is sent and to whom -> `api.approveInquiry(draft.id, {to, subject, body})` (Lane 2 confirms whether the approve id is the draft id).
6. **Thread timeline** with manual status updates (`api.updateInquiryStatus`).
7. **Market report**, visibly separate from billing findings, with the caveat "Above-market rent is not a billing error."
8. **Renewal comparison** table (rows, monthly totals, annual impact, changed clauses).
9. **Upgrade**: Premium gating, TEST MODE badge, `api.checkout()` then redirect to `purchaseUrl`. $4.99/month only; no percentage fees anywhere in copy.
10. **Retention loop**: Rent Check-in streak, Rent Score, savings jar (confirmed savings), shareable result card ("Recoup caught $425 this month").

## After the UI works end to end on fixtures

1. **String market comps** in `lib/market/index.ts` (`getMarketReport`): test target listing sites first (some return 403 or need approval); read `docs.usestring.ai` for the current API; on any failure return the fixture with `source: "fixture"`. Keep `STRING_API_KEY` in env only. Record which sites worked in `docs/pitch.md` notes.
2. **`docs/pitch.md`**: the 3-minute script (beats: problem + Peri evidence; Bilt bridge + upload; extract + reconcile; $425 reveal; evidence drawer; draft, approve, send; String comps; Whop upgrade; streak + share card + "missing from the MCP" + close), 5 slides, the "missing from the MCP" slide built from `docs/mcp-gaps.md`, and a backup video shot list.

## Done when

`pnpm typecheck && pnpm lint && pnpm test && pnpm build` pass, every screen works in both fixture modes with no dead clicks, and the PR template checklist is filled in.
