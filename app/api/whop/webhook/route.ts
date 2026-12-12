import { handle, ok } from "@/lib/http";
import { WebhookResponseSchema } from "@/lib/schemas";

// STUB. TODO(lane2): verify with unwrapWebhook(rawBody, { headers, key: WHOP_WEBHOOK_SECRET }) from "@whop/sdk/helpers" (see the
// event names in node_modules/@whop/sdk, e.g. membership.activated / membership.deactivated / payment.succeeded), handle membership activated/deactivated + payment events
// idempotently (dedupe on event id), and write the Entitlement. Grants nothing yet.
export const POST = handle(async (req: Request) => {
  await req.text();
  return ok(WebhookResponseSchema, { received: true });
});
