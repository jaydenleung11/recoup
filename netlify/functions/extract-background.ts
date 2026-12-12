// Background function (Lane 2 owns the plumbing; Lane 3 owns lib/extract).
// TODO(lane2): read the uploaded PDF from Blobs, call extractDocument(), store the ExtractedDocument.
import type { Config } from "@netlify/functions";

async function extractBackground(req: Request) {
  await req.text();
  console.log("[extract-background] stub run: nothing extracted");
}

export default extractBackground;

export const config: Config = { background: true, path: "/api/background/extract" };
