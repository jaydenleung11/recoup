// lib/extract/client.ts. Thin seam over the Anthropic SDK so extraction can be tested with a fake.
// On Netlify, the AI Gateway supplies ANTHROPIC_API_KEY and ANTHROPIC_BASE_URL at runtime and the SDK reads both from the
// environment. No key is read, stored or logged here. With no key the factory returns null.
import Anthropic from "@anthropic-ai/sdk";
import type { DocKind } from "../contracts";

export type FileMime = "application/pdf" | "image/png" | "image/jpeg";

export interface ExtractRequest {
  kind: DocKind;
  system: string;
  instruction: string;
  file: { mimeType: FileMime; base64: string };
  tool: { name: string; description: string; inputSchema: Record<string, unknown> };
  /** Why the previous attempt was rejected, on the retry. */
  feedback?: string;
}

export interface ExtractClient {
  /** Resolves the tool input the model produced (undefined if it produced none). Rejects on transport errors. */
  extract(req: ExtractRequest): Promise<unknown>;
}

/** The model ran out of output tokens, so the recorded values may be cut off. */
export class TruncatedError extends Error {
  constructor() {
    super("extraction output was truncated (max_tokens)");
  }
}

export const REQUEST_TIMEOUT_MS = 55_000;

export const DEFAULT_MODEL = "claude-sonnet-5-5";

export function createAnthropicExtractClient(
  env: Record<string, string | undefined> = process.env,
): ExtractClient | null {
  if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN) return null;
  const sdk = new Anthropic();
  const model = env.CLAUDE_MODEL || DEFAULT_MODEL;
  return {
    async extract(req) {
      const fileBlock: Anthropic.ContentBlockParam =
        req.file.mimeType === "application/pdf"
          ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: req.file.base64 } }
          : { type: "image", source: { type: "base64", media_type: req.file.mimeType, data: req.file.base64 } };
      const text = req.feedback ? `${req.instruction}\n\n${req.feedback}` : req.instruction;
      const res = await sdk.messages.create(
        {
          model,
          max_tokens: 6000,
          system: req.system,
          tools: [
            {
              name: req.tool.name,
              description: req.tool.description,
              input_schema: req.tool.inputSchema as Anthropic.Tool["input_schema"],
            },
          ],
          tool_choice: { type: "tool", name: req.tool.name },
          messages: [{ role: "user", content: [fileBlock, { type: "text", text }] }],
        },
        { timeout: REQUEST_TIMEOUT_MS, maxRetries: 1 },
      );
      if (res.stop_reason === "max_tokens") throw new TruncatedError();
      return res.content.find((b) => b.type === "tool_use")?.input;
    },
  };
}
