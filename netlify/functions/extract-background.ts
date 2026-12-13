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
  if (job.status === "failed") {
    // Presence only (never a value or prefix): tells "no AI Gateway env in this function" from "the model call failed".
    const has = (v: string | undefined) => (v ? "yes" : "no");
    const key = has(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
    console.log(`[extract-background] ${job.id}: failed ai_env key=${key} base=${has(process.env.ANTHROPIC_BASE_URL)}`);
    return;
  }
  console.log(`[extract-background] ${job.id}: ${job.status}`);
}

export default extractBackground;

export const config: Config = { background: true, path: "/api/background/extract" };
