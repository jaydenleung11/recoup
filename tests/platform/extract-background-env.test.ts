// extract-background logs a safe ai_env summary for failed jobs: presence only, never values.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runExtraction = vi.hoisted(() => vi.fn());
vi.mock("../../lib/platform/uploads", () => ({ runExtraction }));

import extractBackground from "../../netlify/functions/extract-background";

const ID = "3f2b8c1e-9d4a-4f6b-8a2c-1e5d7f9a0b3c";
const KEY = "sk-ant-SECRET-KEY-value";
const BASE = "https://SECRET-BASE.example/gateway";
const run = () => extractBackground(new Request("http://x/api/background/extract", { method: "POST", body: JSON.stringify({ id: ID }) }));

let out: () => string[];
beforeEach(() => {
  const spies = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
  out = () => spies.flatMap((s) => s.mock.calls.map((c: unknown[]) => c.map(String).join(" ")));
  vi.stubEnv("ANTHROPIC_API_KEY", undefined);
  vi.stubEnv("ANTHROPIC_AUTH_TOKEN", undefined);
  vi.stubEnv("ANTHROPIC_BASE_URL", undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("extract-background ai_env line", () => {
  it("failed job with key and base set: key=yes base=yes, no values logged", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", KEY);
    vi.stubEnv("ANTHROPIC_BASE_URL", BASE);
    runExtraction.mockResolvedValue({ id: ID, status: "failed" });
    await run();
    expect(out().filter((l) => l.includes("ai_env"))).toEqual([`[extract-background] ${ID}: failed ai_env key=yes base=yes`]);
    expect(out()).toHaveLength(1);
    const all = out().join("\n");
    expect(all).not.toContain(KEY);
    expect(all).not.toContain("SECRET-BASE");
  });

  it("ANTHROPIC_AUTH_TOKEN counts as a key", async () => {
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "tok-SECRET");
    runExtraction.mockResolvedValue({ id: ID, status: "failed" });
    await run();
    expect(out()).toEqual([`[extract-background] ${ID}: failed ai_env key=yes base=no`]);
  });

  it("failed job with nothing set: key=no base=no", async () => {
    runExtraction.mockResolvedValue({ id: ID, status: "failed" });
    await run();
    expect(out()).toEqual([`[extract-background] ${ID}: failed ai_env key=no base=no`]);
  });

  it("done job keeps the plain line with no ai_env", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", KEY);
    runExtraction.mockResolvedValue({ id: ID, status: "done" });
    await run();
    expect(out()).toEqual([`[extract-background] ${ID}: done`]);
  });
});
