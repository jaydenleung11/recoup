// lib/platform/entitlement.ts. Premium entitlement (Lane 2, Terminal B). Written only by the verified Whop webhook.
import type { Entitlement } from "@/lib/contracts";

export const DEMO_USER = "demo";
export const FREE_ENTITLEMENT: Entitlement = { tier: "free", status: "none", source: "demo" };
export const entitlementKey = (userId: string) => `entitlement/${userId}`;

/** PREMIUM_GATING=enforce|bypass. Default: bypass when DATA_SOURCE=fixture (or unset), enforce otherwise. */
export function gatingMode(): "enforce" | "bypass" {
  throw new Error("NotImplemented: gatingMode (node B2)");
}

/** The stored entitlement for userId (default "demo"), or FREE_ENTITLEMENT when none is stored. */
export async function getEntitlement(userId: string = DEMO_USER): Promise<Entitlement> {
  void userId;
  return FREE_ENTITLEMENT; // STUB (node B2): read entitlement/<userId> from getStore()
}

/** Store key entitlement/<userId>. Called only from the verified webhook. */
export async function setEntitlement(userId: string, e: Entitlement): Promise<void> {
  void userId;
  void e;
  throw new Error("NotImplemented: setEntitlement (node B2)");
}

/** null when the request may proceed; otherwise a 402 apiError("premium_required"). */
export async function requirePremium(req: Request, userId: string = DEMO_USER): Promise<Response | null> {
  void req;
  void userId;
  return null; // STUB (node B2)
}
