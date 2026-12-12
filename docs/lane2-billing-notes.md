# Lane 2 billing notes (Terminal B: Whop Premium)

Recoup Premium is a **$4.99/month Whop subscription**, and that's the only way Recoup makes money. There are no percentage, application or success fees anywhere. Whop stays in **sandbox** (`WhopEnvironment.Sandbox`) until eligibility is confirmed.

## Flow

```
UI "Upgrade" -> POST /api/billing/checkout -> Whop checkout configuration (variant = WHOP_PREMIUM_PLAN_ID, metadata { userId: "demo" })
  -> renter pays on Whop's purchase_url -> Whop POSTs /api/whop/webhook (Standard Webhooks signature)
  -> verified + deduped -> Entitlement stored at entitlement/demo -> GET /api/entitlement = premium
  -> /api/market and /api/renewal stop returning 402
```

## API

| Route | Behavior |
|---|---|
| `POST /api/billing/checkout` | 200 `CheckoutResponse { purchaseUrl, planId, environment: "sandbox" }`. 501 `billing_not_configured` when `WHOP_API_KEY` or `WHOP_PREMIUM_PLAN_ID` is missing. 502 `checkout_failed` when the Whop API errors, and 502 `checkout_unavailable` when there is no `purchase_url`. |
| `POST /api/whop/webhook` | Verifies the raw body with `unwrapWebhook` from `@whop/sdk/helpers`. 401 `invalid_signature` (unsigned, forged, tampered or stale). 501 `webhook_not_configured` when no secret is set. Dedupes on `webhook-id` (`whop/event/<id>`), so a duplicate returns 200 `{ received: true }` without reprocessing. 400 `invalid_event` for a verified but malformed membership event, which is not marked processed, so a fixed redelivery still applies. |
| `GET /api/entitlement` | Returns the stored `Entitlement`. The default is `{ tier: "free", status: "none", source: "demo" }`. |
| `GET /api/market`, `GET /api/renewal` | 402 `premium_required` unless the entitlement is premium **and** active (`past_due` counts as not entitled), or gating is bypassed. |

## Webhook event mapping

| Event | Entitlement |
|---|---|
| `membership.activated`, `membership.went_valid` | premium / active / whop, with `whopMembershipId`, and `renewsAt` = `current_period_end` |
| `membership.deactivated`, `membership.went_invalid` | free / canceled / whop |
| `payment.succeeded` (the brief's unlock event) | premium / active / whop, **only for the Premium plan** (`data.variant_id === WHOP_PREMIUM_PLAN_ID`), with `whopMembershipId` = `data.membership_id`, keeping `renewsAt` from the same membership. Payments for any other plan change nothing, even with metadata. |
| anything else | ignored, 200 |

**User mapping.** Checkout sends `metadata: { userId }`, and Whop copies checkout metadata onto memberships, so the webhook uses `data.metadata.userId`. If that is missing, it falls back to `"demo"` when `data.variant_id === WHOP_PREMIUM_PLAN_ID`. Membership events for other plans with no metadata are ignored. Only `"demo"` is accepted, because the app has a single demo user. A deactivation whose membership id differs from the stored `whopMembershipId` is ignored, so a late event for an older membership can't downgrade a newer active one.

**Known limit:** dedupe is get-then-set, not atomic. Two deliveries of the same id at the same moment can both be processed. That is harmless here, because both carry the same verified payload.

The handler never logs payloads, headers or secrets. The dedupe record stores only the event type and when it was processed.

## Signature details (for tests)

`unwrapWebhook` base64-encodes the literal UTF-8 bytes of the whole `ws_...` secret before handing it to `standardwebhooks`, so the effective HMAC-SHA256 key is the raw secret bytes. The signed content is `<webhook-id>.<webhook-timestamp>.<raw body>`, the header is `webhook-signature: v1,<base64>`, and the timestamp tolerance is 5 minutes. The tests reproduce this with `node:crypto` and add no new dependencies.

## Gating

`PREMIUM_GATING=enforce|bypass`. When it is unset, gating is `bypass` if `DATA_SOURCE` is `fixture` (or unset) and `enforce` otherwise. Set **`PREMIUM_GATING=enforce` on the deployed demo**, so the 402 → upgrade → webhook → unlocked flow is real. Fixture browsing stays open locally by default.

## Env vars (values in Netlify and `.env.local` only, never committed)

| Name | Purpose |
|---|---|
| `WHOP_API_KEY` | Sandbox company API key (bearer `token`) |
| `WHOP_COMPANY_ID` | `biz_...`, sent as `account_id` when set |
| `WHOP_PREMIUM_PLAN_ID` | `plan_...` for the $4.99/month plan |
| `WHOP_WEBHOOK_SECRET` | `ws_...` signing secret of the sandbox webhook, passed verbatim |
| `WHOP_ENVIRONMENT` | `sandbox` (or unset). Any other value is refused (501), so a production client is never built; sandbox and production keys look identical |
| `WHOP_CHECKOUT_REDIRECT_URL` | Optional post-checkout redirect |
| `PREMIUM_GATING` | `enforce` / `bypass` (requested from Terminal A for `.env.example`) |

## Key check

`pnpm exec tsx scripts/whop-check.ts` calls `accounts.me()` and prints only `environment=<env> account=biz_ok|NOT_biz`. It never prints the key or the account id, and exits with 1 unless the key belongs to a `biz_` account.

## Smoke

`pnpm exec tsx scripts/smoke-billing.ts` (`SMOKE_BASE_URL` defaults to `http://localhost:3001`). The server's env can't be seen from the client, so pass the expectations:

```
SMOKE_GATING=enforce SMOKE_BILLING=configured SMOKE_WEBHOOK=configured SMOKE_BASE_URL=https://<site> pnpm exec tsx scripts/smoke-billing.ts
SMOKE_EXPECT_TIER=premium ...   # after the HB3 sandbox purchase
```

It checks: the entitlement tier, that an unsigned or forged webhook is rejected, 402 gating on market and renewal, and that checkout returns a URL (or 501 when unconfigured).

## Human setup

1. **HB1.** In the Whop sandbox dashboard, create the product "Recoup Premium" with a $4.99/month renewing plan. Put `WHOP_API_KEY`, `WHOP_COMPANY_ID` and `WHOP_PREMIUM_PLAN_ID` in `.env.local` (billing worktree) and in Netlify.
2. **HB2.** After the deploy, create a sandbox webhook to `https://<site>/api/whop/webhook` for the membership and payment events, then set `WHOP_WEBHOOK_SECRET` in Netlify.
3. **HB3.** Make a sandbox test purchase, then confirm that `GET /api/entitlement` returns `tier: "premium"`.
