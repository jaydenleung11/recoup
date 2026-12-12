// lib/platform/whop.ts. Whop sandbox client + checkout (Lane 2, Terminal B). $4.99/mo subscription only; no percentage fees.
import { WhopClient } from "@whop/sdk";
import type { CreateCheckout } from "@/lib/seams";

/** Thrown when WHOP_API_KEY / WHOP_PREMIUM_PLAN_ID (or WHOP_COMPANY_ID) are missing. The route maps it to 501 billing_not_configured. */
export class BillingNotConfigured extends Error {
  constructor(missing: string[]) {
    super(`Billing is not configured (missing ${missing.join(", ")})`);
    this.name = "BillingNotConfigured";
  }
}

/** Sandbox WhopClient authenticated with WHOP_API_KEY. Throws BillingNotConfigured when the key is missing. */
export function whop(): WhopClient {
  throw new Error("NotImplemented: whop (node B1)");
}

/** Creates a checkout configuration for WHOP_PREMIUM_PLAN_ID with metadata { userId }; returns { purchaseUrl, planId, environment: "sandbox" }. */
export const createCheckout: CreateCheckout = async (userId) => {
  void userId;
  throw new Error("NotImplemented: createCheckout (node B1)");
};
