import { connection } from "next/server";
import { handle, ok } from "@/lib/http";
import { EntitlementSchema } from "@/lib/schemas";

// TODO(lane2): read the Entitlement written by the verified Whop webhook.
export const GET = handle(async () => {
  await connection(); // per-request: never prerender entitlement
  return ok(EntitlementSchema, { tier: "free", status: "none", source: "demo" });
});
