// lib/explain/llm.ts. Thin LLM seam so explain/draft can be tested with a fake and degrade to templates.
// On Netlify, the AI Gateway injects ANTHROPIC_API_KEY and ANTHROPIC_BASE_URL at runtime, and the SDK reads both from
// the environment, so no key lives in this repo. With no key present there is no client and callers use the template.
import Anthropic from "@anthropic-ai/sdk";

export interface LlmMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LlmClient {
  complete(req: { system: string; messages: LlmMessage[]; maxTokens: number }): Promise<string>;
}

export const DEFAULT_MODEL = "claude-sonnet-5-5";

export function createAnthropicClient(env: Record<string, string | undefined> = process.env): LlmClient | null {
  if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN) return null;
  const sdk = new Anthropic();
  const model = env.CLAUDE_MODEL || DEFAULT_MODEL;
  return {
    async complete({ system, messages, maxTokens }) {
      const res = await sdk.messages.create({ model, max_tokens: maxTokens, system, messages });
      return res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    },
  };
}

let cached: LlmClient | null | undefined;
/** Process-wide default client; null when no credentials are available. */
export function defaultClient(): LlmClient | null {
  if (cached === undefined) cached = createAnthropicClient();
  return cached;
}
