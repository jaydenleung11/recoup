// Background function (Lane 2 owns the plumbing; Lane 3 owns lib/extract). Runs one extraction job.
// Netlify retries a background function that throws, so bad input is logged and dropped instead.
import type { Config } from "@netlify/functions";
import { z } from "zod";
import { runExtraction } from "../../lib/platform/uploads";

const BodySchema = z.object({ id: z.uuid() });

async function extractBackground(req: Request) {
  const body = BodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    console.warn("[extract-background] ignored an invalid request");
    return;
  }
  const job = await runExtraction(body.data.id);
  console.log(`[extract-background] ${job.id}: ${job.status}`);
}

export default extractBackground;

export const config: Config = { background: true, path: "/api/background/extract" };
