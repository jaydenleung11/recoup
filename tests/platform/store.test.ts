import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ getStore: vi.fn() }));
vi.mock("@netlify/blobs", () => ({ getStore: sdk.getStore }));

import { BlobsStore, MemoryStore, blobsFetch, getStore, resetStoreForTests } from "@/lib/store";

function missingEnv(): never {
  const err = new Error("The environment has not been configured to use Netlify Blobs.");
  err.name = "MissingBlobsEnvironmentError";
  throw err;
}

beforeEach(() => {
  sdk.getStore.mockReset();
  sdk.getStore.mockImplementation(missingEnv);
  resetStoreForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetStoreForTests();
});

describe("MemoryStore", () => {
  it("round-trips JSON", async () => {
    const s = new MemoryStore();
    const value = { a: 1, b: ["x", null], c: { d: true } };
    await s.set("draft/1", value);
    expect(await s.get("draft/1")).toEqual(value);
    expect(await s.get("draft/missing")).toBeUndefined();
  });

  it("lists by prefix, sorted, across JSON and bytes", async () => {
    const s = new MemoryStore();
    await s.set("thread/b", 1);
    await s.set("thread/a", 2);
    await s.set("draft/z", 3);
    await s.setBytes("thread/c", new Uint8Array([1]));
    expect(await s.list("thread/")).toEqual(["thread/a", "thread/b", "thread/c"]);
    expect(await s.list("nope/")).toEqual([]);
  });

  it("deletes JSON and bytes", async () => {
    const s = new MemoryStore();
    await s.set("approval/1", { ok: true });
    await s.setBytes("upload/1", new Uint8Array([9]));
    await s.delete("approval/1");
    await s.delete("upload/1");
    expect(await s.get("approval/1")).toBeUndefined();
    expect(await s.getBytes("upload/1")).toBeUndefined();
    expect(await s.list("")).toEqual([]);
  });

  it("round-trips bytes 0..255 and a 1 MB buffer intact", async () => {
    const s = new MemoryStore();
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    await s.setBytes("upload/all", all);
    expect(Array.from((await s.getBytes("upload/all"))!)).toEqual(Array.from(all));

    const big = new Uint8Array(1024 * 1024);
    for (let i = 0; i < big.length; i++) big[i] = (i * 31 + 7) & 0xff;
    await s.setBytes("upload/big", big);
    const out = (await s.getBytes("upload/big"))!;
    expect(out.length).toBe(big.length);
    expect(Buffer.from(out).equals(Buffer.from(big))).toBe(true);
    expect(await s.getBytes("upload/missing")).toBeUndefined();
  });

  it("stored bytes cannot be mutated through the passed or returned array", async () => {
    const s = new MemoryStore();
    const input = new Uint8Array([1, 2, 3]);
    await s.setBytes("upload/1", input);
    input[0] = 99;
    const first = (await s.getBytes("upload/1"))!;
    expect(Array.from(first)).toEqual([1, 2, 3]);
    first[1] = 99;
    expect(Array.from((await s.getBytes("upload/1"))!)).toEqual([1, 2, 3]);
  });
});

describe("getStore", () => {
  it("returns a MemoryStore without throwing when there is no Blobs environment", () => {
    let s: unknown;
    expect(() => {
      s = getStore();
    }).not.toThrow();
    expect(s).toBeInstanceOf(MemoryStore);
  });

  it("keeps the singleton across calls (on globalThis) until reset", async () => {
    const a = getStore();
    await a.set("snapshot/u", { n: 1 });
    const b = getStore();
    expect(b).toBe(a);
    expect((globalThis as { __recoupStore?: unknown }).__recoupStore).toBe(a);
    expect(await b.get("snapshot/u")).toEqual({ n: 1 });
    resetStoreForTests();
    const c = getStore();
    expect(c).not.toBe(a);
    expect(await c.get("snapshot/u")).toBeUndefined();
  });

  it("uses Netlify Blobs store 'recoup' with strong consistency when a context exists", () => {
    sdk.getStore.mockReturnValue({});
    expect(getStore()).toBeInstanceOf(BlobsStore);
    expect(sdk.getStore).toHaveBeenCalledWith("recoup", { consistency: "strong", fetch: blobsFetch });
  });

  it("RECOUP_STORE=memory forces memory even with a Blobs context", () => {
    vi.stubEnv("RECOUP_STORE", "memory");
    sdk.getStore.mockReturnValue({});
    expect(getStore()).toBeInstanceOf(MemoryStore);
    expect(sdk.getStore).not.toHaveBeenCalled();
  });
});

describe("BlobsStore (mocked @netlify/blobs)", () => {
  function fakeBlobs() {
    return {
      get: vi.fn(),
      set: vi.fn().mockResolvedValue({ modified: true }),
      setJSON: vi.fn().mockResolvedValue({ modified: true }),
      delete: vi.fn().mockResolvedValue(undefined),
      list: vi.fn(),
    };
  }
  function blobsStoreFor(fake: ReturnType<typeof fakeBlobs>) {
    sdk.getStore.mockReturnValue(fake);
    const s = getStore();
    expect(s).toBeInstanceOf(BlobsStore);
    return s;
  }

  it("JSON get/set use type json and setJSON; null maps to undefined", async () => {
    const fake = fakeBlobs();
    const s = blobsStoreFor(fake);
    await s.set("draft/1", { a: 1 });
    expect(fake.setJSON).toHaveBeenCalledWith("draft/1", { a: 1 });
    fake.get.mockResolvedValueOnce({ a: 1 }).mockResolvedValueOnce(null);
    expect(await s.get("draft/1")).toEqual({ a: 1 });
    expect(await s.get("draft/2")).toBeUndefined();
    expect(fake.get).toHaveBeenCalledWith("draft/1", { type: "json" });
  });

  it("getBytes converts the arrayBuffer to Uint8Array; missing is undefined", async () => {
    const fake = fakeBlobs();
    const s = blobsStoreFor(fake);
    fake.get.mockResolvedValueOnce(Uint8Array.from([0, 128, 255]).buffer).mockResolvedValueOnce(null);
    const out = await s.getBytes("upload/1");
    expect(out).toBeInstanceOf(Uint8Array);
    expect(Array.from(out!)).toEqual([0, 128, 255]);
    expect(fake.get).toHaveBeenCalledWith("upload/1", { type: "arrayBuffer" });
    expect(await s.getBytes("upload/2")).toBeUndefined();
  });

  it("setBytes sends an exact-length ArrayBuffer copy, even for a subarray view", async () => {
    const fake = fakeBlobs();
    const s = blobsStoreFor(fake);
    const backing = Uint8Array.from([7, 1, 2, 3, 8]);
    await s.setBytes("upload/1", backing.subarray(1, 4));
    const [key, body] = fake.set.mock.calls[0] as [string, ArrayBuffer];
    expect(key).toBe("upload/1");
    expect(body).toBeInstanceOf(ArrayBuffer);
    expect(Array.from(new Uint8Array(body))).toEqual([1, 2, 3]);
    expect(body).not.toBe(backing.buffer);
  });

  it("list flattens paginated results and sorts keys", async () => {
    const fake = fakeBlobs();
    const s = blobsStoreFor(fake);
    fake.list.mockReturnValue(
      (async function* () {
        yield {
          blobs: [
            { key: "thread/c", etag: "1" },
            { key: "thread/a", etag: "2" },
          ],
          directories: [],
        };
        yield { blobs: [{ key: "thread/b", etag: "3" }], directories: [] };
      })(),
    );
    expect(await s.list("thread/")).toEqual(["thread/a", "thread/b", "thread/c"]);
    expect(fake.list).toHaveBeenCalledWith({ prefix: "thread/", paginate: true });
  });

  it("delete calls the SDK delete", async () => {
    const fake = fakeBlobs();
    const s = blobsStoreFor(fake);
    await s.delete("approval/1");
    expect(fake.delete).toHaveBeenCalledWith("approval/1");
  });
});

describe("blobsConsistency / storeKind (coordinator hardening)", () => {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64");
  afterEach(() => vi.unstubAllEnvs());
  it("uses strong only when the context has uncachedEdgeURL", async () => {
    const { blobsConsistency } = await import("../../lib/store");
    vi.stubEnv("NETLIFY_BLOBS_CONTEXT", enc({ siteID: "s", token: "t", edgeURL: "https://e" }));
    expect(blobsConsistency()).toBe("eventual");
    vi.stubEnv(
      "NETLIFY_BLOBS_CONTEXT",
      enc({ siteID: "s", token: "t", edgeURL: "https://e", uncachedEdgeURL: "https://u" }),
    );
    expect(blobsConsistency()).toBe("strong");
  });
  it("reports memory without a Blobs context", async () => {
    const { storeKind } = await import("../../lib/store");
    vi.stubEnv("NETLIFY_BLOBS_CONTEXT", "");
    vi.stubEnv("RECOUP_STORE", "memory");
    expect(storeKind()).toBe("memory");
  });
});
