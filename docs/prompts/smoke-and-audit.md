Read CLAUDE.md. Run in plan mode on branch `lane2/smoke-audit` (read-only: change nothing unless asked). Plan first.

# Smoke test + repo audit (run at every sync point)

## 1. Smoke

1. `pnpm install`, then `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. Record any failure verbatim.
2. Start `pnpm dev` in the background, run `pnpm smoke` (fixture mode, both `issues` and `clean`), then stop only the dev server you started.
3. Walk the main path by hand through the API: audit -> explain a finding -> draft an inquiry -> approve -> thread -> status update -> entitlement -> checkout. Note anything that returns a placeholder or an error.
4. If a deployed URL exists, also run `SMOKE_BASE_URL=https://<site>.netlify.app pnpm smoke`.

## 2. Audit

- **Secrets**: grep the tracked tree (`git ls-files`) for `sk-`, `Bearer`, `ws_`, `token`, `secret`, private keys, and real-looking emails. Only `.env.example` (placeholders) may mention env names. Check `git log -p` for anything committed and later deleted.
- **Approval**: verify that nothing can send email without an approval whose hash matches recipient + subject + body, and that editing the body after approval blocks sending.
- **Recipients**: verify `DEMO_RECIPIENT` is enforced unless `ALLOW_REAL_RECIPIENTS=true`.
- **Bilt writes**: verify no Bilt write tool (`make_reservation`, `cancel_dining_reservation`, `book_fitness_class`, `cancel_fitness_classes_booking`, `freeze_bilt_card`, `unfreeze_bilt_card`) is referenced in code outside the deny lists, reachable through the allowlist, or allowed in `.claude/settings.json`.
- **Fees**: verify no percentage or success-fee logic or copy exists anywhere.
- **Data**: verify fixtures contain no real data (only `*.example` emails, "Demo Property", "Alex Demo") and the UI shows DEMO DATA for fixture data.
- **Determinism**: verify detection and amounts are computed in code, not by Claude.

## 3. Report

Print a checklist: each item `[x]` pass or `[ ]` fail with file:line and a one-line reason. **Do not fix other lanes' code**; list who owns each failure (see the ownership table in CLAUDE.md).
