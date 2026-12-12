// T7b: the background function runs a valid job and ignores anything else.
import { beforeEach, describe, expect, it, vi } from "vitest";

const runExtraction = vi.hoisted(() => vi.fn(async (id: string) => ({ id, status: "done" })));
vi.mock("../../lib/platform/uploads", () => ({ runExtraction }));

import extractBackground from "../../netlify/functions/extract-background";

const post = (body: string) => new Request("http://x/api/background/extract", { method: "POST", body });

beforeEach(() => {
  runExtraction.mockClear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("extract-background", () => {
  it("runs the job named in the body", async () => {
    const id = "3f2b8c1e-9d4a-4f6b-8a2c-1e5d7f9a0b3c";
    await extractBackground(post(JSON.stringify({ id })));
    expect(runExtraction).toHaveBeenCalledExactlyOnceWith(id);
  });

  it("ignores bad JSON and ids that are not UUIDs, without throwing", async () => {
    await extractBackground(post("not json"));
    await extractBackground(post(JSON.stringify({ id: "../approval/x" })));
    expect(runExtraction).not.toHaveBeenCalled();
  });
});
