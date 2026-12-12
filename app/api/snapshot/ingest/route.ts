import { handle, ok } from "@/lib/http";
import { IngestResponseSchema } from "@/lib/schemas";

// STUB. TODO(lane2): verify HMAC-SHA256 of the raw body with INGEST_SECRET (header x-recoup-signature),
// parse with HousingSnapshotSchema, store at snapshot/<userId>. Until then nothing is stored.
export const POST = handle(async (req: Request) => {
  await req.text();
  return ok(IngestResponseSchema, { ok: true, stored: false });
});
