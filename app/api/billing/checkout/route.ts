import { handle, ok } from "@/lib/http";
import { CheckoutResponseSchema } from "@/lib/schemas";

// STUB. TODO(lane2): create a Whop checkout configuration for WHOP_PREMIUM_PLAN_ID (check @whop/sdk types)
// and return its purchase_url. $4.99/mo subscription only; no percentage fees.
export const POST = handle(async () => {
  return ok(CheckoutResponseSchema, {
    purchaseUrl: "https://whop.example/PLACEHOLDER-checkout-not-configured",
    planId: process.env.WHOP_PREMIUM_PLAN_ID || "plan_PLACEHOLDER",
    environment: "sandbox",
  });
});
