import { connection } from "next/server";
import { handle, ok } from "@/lib/http";
import { getEntitlement } from "@/lib/platform/entitlement";
import { EntitlementSchema } from "@/lib/schemas";

// Entitlement written by the verified Whop webhook (node B3); FREE_ENTITLEMENT when none is stored.
export const GET = handle(async () => {
  await connection(); // per-request: never prerender entitlement
  return ok(EntitlementSchema, await getEntitlement());
});
