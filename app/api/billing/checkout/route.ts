import { WhopError } from "@whop/sdk";
import { apiError, handle, ok } from "@/lib/http";
import { BillingNotConfigured, CheckoutUnavailable, createCheckout } from "@/lib/platform/whop";
import { CheckoutResponseSchema } from "@/lib/schemas";

// Whop sandbox checkout for the $4.99/mo Premium plan (single demo user). No percentage or success fees.
export const POST = handle(async () => {
  try {
    return ok(CheckoutResponseSchema, await createCheckout("demo"));
  } catch (err) {
    if (err instanceof BillingNotConfigured) return apiError(501, "billing_not_configured", err.message);
    if (err instanceof CheckoutUnavailable) return apiError(502, "checkout_unavailable", err.message);
    // Never echo the upstream body or log the payload.
    if (err instanceof WhopError) return apiError(502, "checkout_failed", "Whop checkout could not be created");
    throw err;
  }
});
