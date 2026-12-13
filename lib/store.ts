// lib/store.ts. Key-value store seam (Lane 2 owns).
// getStore() returns a BlobsStore over the Netlify Blobs site store "recoup" (strong consistency, so
// read-after-write holds for the approval flow) when a Blobs context exists (Netlify sets
// NETLIFY_BLOBS_CONTEXT / globalThis.netlifyBlobsContext). Otherwise, or with RECOUP_STORE=memory, it
// returns a MemoryStore singleton kept on globalThis so it survives dev hot reload. Never throws.
// JSON values via get/set; binary values (uploaded PDFs) via getBytes/setBytes. Keys:
//   snapshot/<user>  draft/<id>  approval/<id>  thread/<id>  entitlement/<user>
//   whop/event/<webhookId>  upload/<id>  extracted/<id>  checkin/<period>  ingest-seen/<sha256(sig)>
import { getStore as getBlobsStore, type Store as NetlifyStore } from "@netlify/blobs";

export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  list(prefix: string): Promise<string[]>;
  delete(key: string): Promise<void>;
  /** Binary values (uploaded PDFs). Stored separately from JSON values. */
  getBytes(key: string): Promise<Uint8Array | undefined>;
  setBytes(key: string, bytes: Uint8Array): Promise<void>;
}

export class MemoryStore implements Store {
  private data = new Map<string, string>();
  private bytes = new Map<string, Uint8Array>();
  async get<T>(key: string): Promise<T | undefined> {
    const raw = this.data.get(key);
    return raw === undefined ? undefined : (JSON.parse(raw) as T);
  }
  async set<T>(key: string, value: T): Promise<void> {
    this.bytes.delete(key);
    this.data.set(key, JSON.stringify(value));
  }
  async list(prefix: string): Promise<string[]> {
    const keys = new Set([...this.data.keys(), ...this.bytes.keys()]);
    return [...keys].filter((k) => k.startsWith(prefix)).sort();
  }
  async delete(key: string): Promise<void> {
    this.data.delete(key);
    this.bytes.delete(key);
  }
  async getBytes(key: string): Promise<Uint8Array | undefined> {
    const stored = this.bytes.get(key);
    return stored === undefined ? undefined : stored.slice();
  }
  async setBytes(key: string, bytes: Uint8Array): Promise<void> {
    this.data.delete(key);
    this.bytes.set(key, bytes.slice());
  }
}

export class BlobsStore implements Store {
  constructor(private readonly blobs: NetlifyStore) {}
  async get<T>(key: string): Promise<T | undefined> {
    const value: unknown = await this.blobs.get(key, { type: "json" });
    return value === null || value === undefined ? undefined : (value as T);
  }
  async set<T>(key: string, value: T): Promise<void> {
    await this.blobs.setJSON(key, value);
  }
  async list(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    for await (const page of this.blobs.list({ prefix, paginate: true })) {
      for (const blob of page.blobs) keys.push(blob.key);
    }
    return keys.sort();
  }
  async delete(key: string): Promise<void> {
    await this.blobs.delete(key);
  }
  async getBytes(key: string): Promise<Uint8Array | undefined> {
    const buf: ArrayBuffer | null = await this.blobs.get(key, { type: "arrayBuffer" });
    return buf === null || buf === undefined ? undefined : new Uint8Array(buf);
  }
  async setBytes(key: string, bytes: Uint8Array): Promise<void> {
    // Copy into an exact-length ArrayBuffer (the view may be a window onto a larger buffer).
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    await this.blobs.set(key, copy.buffer);
  }
}

const STORE_NAME = "recoup";
const g = globalThis as typeof globalThis & {
  __recoupStore?: MemoryStore;
  __recoupStoreWarned?: boolean;
  netlifyBlobsContext?: string;
};

/**
 * Strong consistency needs uncachedEdgeURL in the Blobs context; without it every call throws
 * BlobsConsistencyError. Use strong only when the context advertises it, else eventual.
 */
export function blobsConsistency(): "strong" | "eventual" {
  const raw = g.netlifyBlobsContext ?? process.env.NETLIFY_BLOBS_CONTEXT;
  if (!raw) return "strong";
  try {
    const ctx = JSON.parse(Buffer.from(raw, "base64").toString("utf8")) as { uncachedEdgeURL?: string };
    return ctx.uncachedEdgeURL ? "strong" : "eventual";
  } catch {
    return "strong";
  }
}

const NULL_BODY_STATUS = new Set([101, 103, 204, 205, 304]);

/**
 * fetch for the Blobs SDK. @netlify/blobs handles a non-200 (404 = missing key, and its 429/5xx retries) with
 * `await res.body.cancel()`. On a Response from Next.js's patched fetch inside a production request that cancel()
 * never settles, so a get of a missing key hung until Netlify's 30s limit. Non-200 bodies are small: read them here
 * and hand the SDK a plain Response whose cancel() resolves at once. 200 responses pass through untouched (streaming).
 */
export const blobsFetch: typeof fetch = async (input, init) => {
  const res = await globalThis.fetch(input, init);
  if (res.status === 200 || !res.body) return res;
  const body = await res.arrayBuffer();
  return new Response(NULL_BODY_STATUS.has(res.status) ? null : body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
};

/** The Netlify Blobs store, or undefined when there is no Blobs context (the SDK throws MissingBlobsEnvironmentError). */
function tryBlobsStore(): BlobsStore | undefined {
  if (process.env.RECOUP_STORE === "memory") return undefined;
  try {
    return new BlobsStore(getBlobsStore(STORE_NAME, { consistency: blobsConsistency(), fetch: blobsFetch }));
  } catch {
    return undefined;
  }
}

export function getStore(): Store {
  // Not cached: the Blobs context (and its token) comes from the invocation environment.
  const blobs = tryBlobsStore();
  if (blobs) return blobs;
  if (process.env.NETLIFY && process.env.RECOUP_STORE !== "memory" && !g.__recoupStoreWarned) {
    g.__recoupStoreWarned = true;
    console.warn("[store] No Netlify Blobs context on Netlify; using per-instance memory (data will not persist)");
  }
  g.__recoupStore ??= new MemoryStore();
  return g.__recoupStore;
}

/** Which backend getStore() would use right now (for /api/health). */
export function storeKind(): "blobs" | "memory" {
  return getStore() instanceof BlobsStore ? "blobs" : "memory";
}

/** Test helper: drop the MemoryStore singleton so the next getStore() starts empty. */
export function resetStoreForTests(): void {
  g.__recoupStore = undefined;
}
