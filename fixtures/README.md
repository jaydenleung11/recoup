# Fixtures (Lane 3 owns)

Every file here is **fake**: property "Demo Property", manager `manager@demo-property.example`, renter "Alex Demo". All money is integer cents. All fixtures set `source: "fixture"`.

| File                                                               | What                                                                                                             |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `demo.snapshot.json` / `demo.audit.json`                           | Sep-Dec 2026, five December anomalies totalling $425. `demo.audit.json` is the golden output for detector tests. |
| `clean.snapshot.json` / `clean.audit.json`                         | Same lease, every invoice correct: the clean bill of health.                                                     |
| `concession.snapshot.json` / `concession.audit.json`               | Two months; the $300 lease concession is missing from December. Kept separate so the headline stays $425.        |
| `demo.dashboard.json` / `clean.dashboard.json`                     | DashboardSummary for each state.                                                                                 |
| `demo.inquiries.json`, `demo.draft.json`, `explanations.demo.json` | Threads, a template draft, per-finding explanations.                                                             |
| `demo.market.json`                                                 | Seven fake comps; median $2,350, renewal $2,700, 14.9% premium, $4,200/yr.                                       |
| `renewal.demo.json`                                                | Current vs proposed lease and the expected RenewalComparison.                                                    |
| `extract.{lease,invoice,renewal}.json`                             | What `POST /api/documents/extract` returns in fixture mode.                                                      |

`pnpm fixtures:check` verifies every number ties out. Every new JSON file must be registered in `lib/fixtures.ts` (the test enforces it).

## Adding `real.redacted.json` (Lane 3 only)

1. Raw MCP dumps and real documents live in `.local/` (gitignored). Never commit them.
2. Replace names, addresses, emails (use `*.example`), account numbers, unit numbers, and any lease text.
3. Have a second teammate review the file before committing it as `fixtures/real.redacted.json`.
4. If the real account has no anomalies, the real fixture shows a clean state. Never add fabricated findings to real data.
