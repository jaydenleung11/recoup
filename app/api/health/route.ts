// GET /api/health (Lane 2). Which backends this deployment uses. No secrets, no env values.
import { connection } from "next/server";
import { dataSource } from "@/lib/errors";
import { handle } from "@/lib/http";
import { mailerKind } from "@/lib/platform/mailer";
import { storeKind } from "@/lib/store";

export const GET = handle(async () => {
  await connection(); // per-request: reflects the runtime environment, never prerendered
  return Response.json({ store: storeKind(), mailer: mailerKind(), dataSource: dataSource() });
});
