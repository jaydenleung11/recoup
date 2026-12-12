// pnpm exec tsx scripts/whop-check.ts. Confirms WHOP_API_KEY is a sandbox business key (accounts.me() id starts with biz_).
// Prints only the environment and biz_ yes/no: never the key, never the full account id.
import { pathToFileURL } from "node:url";
import { whop } from "../lib/platform/whop";

type AccountsClient = { accounts: { me(): Promise<{ id: string }> } };
export type WhopCheck = { environment: string; isBusiness: boolean };

export async function checkWhopAccount(client?: AccountsClient): Promise<WhopCheck> {
  const c: AccountsClient = client ?? whop();
  const { id } = await c.accounts.me();
  return { environment: process.env.WHOP_ENVIRONMENT || "sandbox", isBusiness: id.startsWith("biz_") };
}

export function formatCheck(r: WhopCheck): string {
  return `whop-check: environment=${r.environment} account=${r.isBusiness ? "biz_ok" : "NOT_biz"}`;
}

async function main() {
  try {
    const r = await checkWhopAccount();
    console.log(formatCheck(r));
    process.exit(r.isBusiness ? 0 : 1);
  } catch (err) {
    // Error names only; SDK error bodies are not printed.
    console.error(`whop-check failed: ${err instanceof Error ? err.name : "unknown error"}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
