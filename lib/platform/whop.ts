// lib/platform/whop.ts. Whop sandbox client + checkout (Lane 2, Terminal B). $4.99/mo subscription only; no percentage fees.
import { WhopClient, WhopEnvironment, type Whop } from "@whop/sdk";
import type { CreateCheckout } from "@/lib/seams";

/** Thrown when WHOP_API_KEY / WHOP_PREMIUM_PLAN_ID (or WHOP_COMPANY_ID) are missing. The route maps it to 501 billing_not_configured. */
export class BillingNotConfigured extends Error {
  constructor(missing: string[]) {
    super(`Billing is not configured (missing ${missing.join(", ")})`);
    this.name = "BillingNotConfigured";
  }
}

/** Thrown when Whop created a checkout configuration but returned no purchase_url. The route maps it to 502 checkout_unavailable. */
export class CheckoutUnavailable extends Error {
  constructor() {
    super("Whop returned no checkout URL");
    this.name = "CheckoutUnavailable";
  }
}

/**
 * Sandbox WhopClient authenticated with WHOP_API_KEY. Throws BillingNotConfigured when the key is missing, or when
 * WHOP_ENVIRONMENT is set to anything but "sandbox": sandbox and production keys look identical, so a production
 * client is never constructed (CLAUDE.md: keep Whop in sandbox until eligibility is confirmed).
 */
export function whop(): WhopClient {
  const env = process.env.WHOP_ENVIRONMENT;
  if (env !== undefined && env !== "" && env !== "sandbox") throw new BillingNotConfigured(["WHOP_ENVIRONMENT=sandbox"]);
  const token = process.env.WHOP_API_KEY;
  if (!token) throw new BillingNotConfigured(["WHOP_API_KEY"]);
  return new WhopClient({ token, environment: WhopEnvironment.Sandbox });
}

/** Creates a checkout configuration for WHOP_PREMIUM_PLAN_ID with metadata { userId }; returns { purchaseUrl, planId, environment: "sandbox" }. */
export const createCheckout: CreateCheckout = async (userId) => {
  const missing = ["WHOP_API_KEY", "WHOP_PREMIUM_PLAN_ID"].filter((name) => !process.env[name]);
  if (missing.length) throw new BillingNotConfigured(missing);
  const planId = process.env.WHOP_PREMIUM_PLAN_ID as string;
  const companyId = process.env.WHOP_COMPANY_ID;
  const redirectUrl = process.env.WHOP_CHECKOUT_REDIRECT_URL;

  // Existing $4.99/mo plan only: no inline variant, no fee fields.
  const request: Whop.CreateCheckoutConfigurationsRequest = {
    variant_id: planId,
    metadata: { userId },
    ...(companyId ? { account_id: companyId } : {}),
    ...(redirectUrl ? { redirect_url: redirectUrl } : {}),
  };
  // HttpResponsePromise resolves to the response body.
  const res = await whop().checkoutConfigurations.create(request);
  if (!res.purchase_url) throw new CheckoutUnavailable();
  return { purchaseUrl: res.purchase_url, planId, environment: "sandbox" };
};
