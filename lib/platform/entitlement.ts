// lib/platform/entitlement.ts. Premium entitlement (Lane 2, Terminal B). Written only by the verified Whop webhook.
import type { Entitlement } from "@/lib/contracts";
import { isFixtureMode } from "@/lib/errors";
import { apiError } from "@/lib/http";
import { EntitlementSchema } from "@/lib/schemas";
import { getStore } from "@/lib/store";

export const DEMO_USER = "demo";
export const FREE_ENTITLEMENT: Entitlement = { tier: "free", status: "none", source: "demo" };
export const entitlementKey = (userId: string) => `entitlement/${userId}`;

/** PREMIUM_GATING=enforce|bypass. Default: bypass when DATA_SOURCE=fixture (or unset), enforce otherwise. */
export function gatingMode(): "enforce" | "bypass" {
  const v = process.env.PREMIUM_GATING;
  if (v === "enforce" || v === "bypass") return v;
  return isFixtureMode() ? "bypass" : "enforce";
}

/** The stored entitlement for userId (default "demo"), or FREE_ENTITLEMENT when none is stored or it is invalid. */
export async function getEntitlement(userId: string = DEMO_USER): Promise<Entitlement> {
  const stored = await getStore().get<unknown>(entitlementKey(userId));
  if (stored === undefined) return FREE_ENTITLEMENT;
  const parsed = EntitlementSchema.safeParse(stored);
  return parsed.success ? parsed.data : FREE_ENTITLEMENT;
}

/** Store key entitlement/<userId>. Called only from the verified webhook. */
export async function setEntitlement(userId: string, e: Entitlement): Promise<void> {
  await getStore().set(entitlementKey(userId), EntitlementSchema.parse(e));
}

/** null when the request may proceed; otherwise a 402 apiError("premium_required"). */
export async function requirePremium(req: Request, userId: string = DEMO_USER): Promise<Response | null> {
  void req;
  if (gatingMode() === "bypass") return null;
  const e = await getEntitlement(userId);
  // Only an active premium membership is entitled. past_due (failed renewal payment) and canceled are
  // treated as not entitled: access returns once the webhook reports the membership active again.
  if (e.tier === "premium" && e.status === "active") return null;
  return apiError(402, "premium_required", "Recoup Premium is required for this feature");
}
