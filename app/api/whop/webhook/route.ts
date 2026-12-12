// POST /api/whop/webhook. Verified (Standard Webhooks via @whop/sdk/helpers), idempotent Whop membership events -> Entitlement.
// Never logs payloads, headers or secrets. Unverified requests never touch the store.
import { unwrapWebhook } from "@whop/sdk/helpers";
import { z } from "zod";
import type { Entitlement } from "@/lib/contracts";
import { BadRequest } from "@/lib/errors";
import { apiError, handle, ok } from "@/lib/http";
import { DEMO_USER, getEntitlement, setEntitlement } from "@/lib/platform/entitlement";
import { ISODateTimeSchema, WebhookResponseSchema } from "@/lib/schemas";
import { getStore } from "@/lib/store";

const ACTIVATE = new Set(["membership.activated", "membership.went_valid"]);
const DEACTIVATE = new Set(["membership.deactivated", "membership.went_invalid"]);

const EventSchema = z.looseObject({ type: z.string().min(1) });
const MembershipSchema = z.looseObject({
  id: z.string().min(1),
  variant_id: z.string().nullish(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
  current_period_end: z.unknown().optional(),
});
type Membership = z.infer<typeof MembershipSchema>;

/** metadata.userId if a non-empty string, else "demo" for our premium plan; only the demo user is accepted for now. */
function userFor(m: Membership): string | undefined {
  const fromMeta = m.metadata?.userId;
  const planId = process.env.WHOP_PREMIUM_PLAN_ID;
  const userId =
    typeof fromMeta === "string" && fromMeta.length > 0
      ? fromMeta
      : planId && m.variant_id === planId
        ? DEMO_USER
        : undefined;
  return userId === DEMO_USER ? userId : undefined;
}

function renewsAt(v: unknown): string | undefined {
  return ISODateTimeSchema.safeParse(v).success && !Number.isNaN(Date.parse(v as string)) ? (v as string) : undefined;
}

export const POST = handle(async (req: Request) => {
  const raw = await req.text();
  const key = process.env.WHOP_WEBHOOK_SECRET;
  if (!key) return apiError(501, "webhook_not_configured", "Whop webhook secret is not configured");

  const headers: Record<string, string> = {};
  req.headers.forEach((value, name) => {
    headers[name.toLowerCase()] = value;
  });

  let event: unknown;
  try {
    event = unwrapWebhook(raw, { headers, key });
  } catch {
    // WebhookVerificationError (missing headers, bad signature, stale timestamp) or anything else: reject.
    return apiError(401, "invalid_signature", "Webhook signature verification failed");
  }

  const webhookId = headers["webhook-id"];
  const store = getStore();
  const eventKey = `whop/event/${webhookId}`;
  if (await store.get(eventKey)) return ok(WebhookResponseSchema, { received: true });

  const parsed = EventSchema.safeParse(event);
  if (!parsed.success) throw new BadRequest("invalid_event", "Webhook event is malformed");
  const { type } = parsed.data;

  if (ACTIVATE.has(type) || DEACTIVATE.has(type)) {
    const m = MembershipSchema.safeParse((event as { data?: unknown }).data);
    if (!m.success) throw new BadRequest("invalid_event", "Membership event is malformed");
    const userId = userFor(m.data);
    // A late deactivation of an older membership must not downgrade a newer active one.
    const current = userId && DEACTIVATE.has(type) ? (await getEntitlement(userId)).whopMembershipId : undefined;
    const stale = current !== undefined && current !== m.data.id;
    if (userId && !stale) {
      const e: Entitlement = ACTIVATE.has(type)
        ? { tier: "premium", status: "active", source: "whop", whopMembershipId: m.data.id }
        : { tier: "free", status: "canceled", source: "whop", whopMembershipId: m.data.id };
      const renews = ACTIVATE.has(type) ? renewsAt(m.data.current_period_end) : undefined;
      if (renews) e.renewsAt = renews;
      await setEntitlement(userId, e);
    }
  }
  // payment.succeeded and unknown types: acknowledged, no entitlement change.

  await store.set(eventKey, { type, processedAt: new Date().toISOString() });
  return ok(WebhookResponseSchema, { received: true });
});
