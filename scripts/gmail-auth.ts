// pnpm exec tsx scripts/gmail-auth.ts. One-time Gmail OAuth consent on the human's machine.
// Reads GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET from env, else from .env.local (override path: GMAIL_AUTH_ENV_FILE).
// Writes GMAIL_REFRESH_TOKEN into that env file. NEVER prints the token.
// Optional GMAIL_AUTH_PORT pins the loopback port (default: ephemeral; fine for "Desktop app" OAuth clients).
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { auth } from "@googleapis/gmail";

const SCOPES = ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.readonly"];

/** Replace the first `KEY=` line (dropping later duplicates) or append one; all other lines are kept byte-for-byte. */
export function upsertEnvLine(contents: string, key: string, value: string): string {
  const eol = contents.includes("\r\n") ? "\r\n" : "\n";
  const lines = contents.length ? contents.split(/\r?\n/) : [];
  const trailing = lines.length > 0 && lines[lines.length - 1] === "";
  if (trailing) lines.pop();
  const isKey = (l: string) => new RegExp(`^\\s*(export\\s+)?${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*=`).test(l);
  const out: string[] = [];
  let done = false;
  for (const l of lines) {
    if (isKey(l)) {
      if (!done) out.push(`${key}=${value}`);
      done = true;
    } else out.push(l);
  }
  if (!done) out.push(`${key}=${value}`);
  return out.join(eol) + eol;
}

/** Minimal dotenv parse: KEY=VALUE, optional `export`, optional surrounding quotes, # comments. */
export function parseEnv(contents: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of contents.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    env[m[1]] = v;
  }
  return env;
}

async function main() {
  const envFile = resolve(process.env.GMAIL_AUTH_ENV_FILE ?? ".env.local");
  const fileEnv = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
  const clientId = process.env.GMAIL_CLIENT_ID || fileEnv.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET || fileEnv.GMAIL_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    console.error(`GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET must be set in the environment or in ${envFile}.`);
    process.exit(1);
  }

  const state = randomBytes(16).toString("hex");
  const server = createServer();
  await new Promise<void>((ok) => server.listen(Number(process.env.GMAIL_AUTH_PORT ?? 0), "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo;
  const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;
  const oauth = new auth.OAuth2(clientId, clientSecret, redirectUri);

  const code = await new Promise<string>((ok, fail) => {
    server.on("request", (req, res) => {
      const url = new URL(req.url ?? "/", redirectUri);
      if (url.pathname !== "/oauth2callback") {
        res.writeHead(404).end();
        return;
      }
      const got = url.searchParams.get("code");
      if (url.searchParams.get("state") !== state || !got) {
        res.writeHead(400, { "content-type": "text/plain" }).end("Authorization failed. You can close this tab.");
        fail(new Error(url.searchParams.get("error") ?? "Missing code or state mismatch"));
        return;
      }
      res.writeHead(200, { "content-type": "text/plain" }).end("Gmail authorized. You can close this tab.");
      ok(got);
    });
    console.log("Open this URL to authorize Gmail:\n");
    console.log(oauth.generateAuthUrl({ access_type: "offline", prompt: "consent", scope: SCOPES, state }));
  }).finally(() => server.close());

  const { tokens } = await oauth.getToken(code);
  if (!tokens.refresh_token) {
    console.error("No refresh token returned. Revoke the app's access in your Google account and run this again.");
    process.exit(1);
  }
  const current = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
  writeFileSync(envFile, upsertEnvLine(current, "GMAIL_REFRESH_TOKEN", tokens.refresh_token));
  console.log(`Saved GMAIL_REFRESH_TOKEN to ${envFile === resolve(".env.local") ? ".env.local" : envFile} (not shown)`);
  console.log("Also set it in Netlify yourself: netlify env:set GMAIL_REFRESH_TOKEN");
}

const invokedDirectly =
  !!process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (invokedDirectly) {
  main().catch((err: unknown) => {
    // Error messages only; never the token or full responses.
    console.error(`gmail-auth failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
