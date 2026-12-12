// Route helpers in lib/http.ts: error mapping, request parsing, output validation, and the GetSnapshot seam.
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { BadRequest, HttpError, NotImplemented } from "../lib/errors";
import { loadFixture } from "../lib/fixtures";
import { getSnapshotFor, handle, ok, readForm, readJson } from "../lib/http";
import { getStore } from "../lib/store";

const read = async (res: Response) => ({ status: res.status, json: await res.json() });
const jsonRequest = (raw: string) =>
  new Request("http://test/api", { method: "POST", headers: { "content-type": "application/json" }, body: raw });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("handle()", () => {
  it("maps HttpError to its status and code", async () => {
    const res = await handle(async () => {
      throw new HttpError(409, "already_sent", "This inquiry was already sent");
    })();
    expect(await read(res)).toEqual({
      status: 409,
      json: { error: "This inquiry was already sent", code: "already_sent" },
    });
  });

  it("maps BadRequest to 400 with its code", async () => {
    const res = await handle(async () => {
      throw new BadRequest("invalid_json", "Request body must be valid JSON");
    })();
    expect(await read(res)).toEqual({
      status: 400,
      json: { error: "Request body must be valid JSON", code: "invalid_json" },
    });
  });

  it("maps ZodError to 400 invalid_request and names the field", async () => {
    const res = await handle(async () => {
      z.object({ subject: z.string(), body: z.string() }).parse({});
      return new Response();
    })();
    const { status, json } = await read(res);
    expect(status).toBe(400);
    expect(json.code).toBe("invalid_request");
    expect(json.error).toMatch(/^subject: .+; body: .+/);
  });

  it("maps NotImplemented to 501", async () => {
    const res = await handle(async () => {
      throw new NotImplemented(3, "runAudit");
    })();
    const { status, json } = await read(res);
    expect(status).toBe(501);
    expect(json.code).toBe("not_implemented");
  });

  it("maps anything else to 500 without leaking the message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handle(async () => {
      throw new Error("internal detail");
    })();
    expect(await read(res)).toEqual({
      status: 500,
      json: { error: "Unexpected server error", code: "internal_error" },
    });
  });
});

describe("readJson() / readForm()", () => {
  it("rejects malformed JSON with invalid_json", async () => {
    await expect(readJson(jsonRequest("{oops"), z.object({}))).rejects.toMatchObject({
      name: "BadRequest",
      code: "invalid_json",
    });
  });

  it("parses valid JSON through the schema", async () => {
    await expect(readJson(jsonRequest('{"a":1}'), z.object({ a: z.number() }))).resolves.toEqual({ a: 1 });
  });

  it("rejects a non-multipart body with invalid_form", async () => {
    await expect(readForm(jsonRequest("{}"))).rejects.toMatchObject({ name: "BadRequest", code: "invalid_form" });
  });
});

describe("ok()", () => {
  it("returns 500 invalid_response when output drifts from the contract", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = ok(z.object({ a: z.number() }), { a: "not a number" } as unknown as { a: number });
    expect(await read(res)).toEqual({
      status: 500,
      json: { error: "Response failed contract validation", code: "invalid_response" },
    });
  });
});

describe("getSnapshotFor()", () => {
  it("ignores stored snapshots in fixture mode, including when DATA_SOURCE is unset", async () => {
    const previous = process.env.DATA_SOURCE;
    delete process.env.DATA_SOURCE;
    try {
      await getStore().set("snapshot/demo", { ...loadFixture("clean.snapshot"), source: "live" });
      const snapshot = await getSnapshotFor(new Request("http://test/api/audit?fixture=issues"));
      expect(snapshot.source).toBe("fixture");
      expect(snapshot.invoices.at(-1)?.total.cents).toBe(310000);

      process.env.DATA_SOURCE = "live";
      expect((await getSnapshotFor(new Request("http://test/api/audit"))).source).toBe("live");
    } finally {
      await getStore().delete("snapshot/demo");
      if (previous === undefined) delete process.env.DATA_SOURCE;
      else process.env.DATA_SOURCE = previous;
    }
  });
});
