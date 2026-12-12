// lib/store.ts. Key-value store seam (Lane 2 owns). In-memory now; Lane 2 adds a Netlify Blobs implementation.
import { NotImplemented } from "./errors";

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
  async get<T>(key: string): Promise<T | undefined> {
    const raw = this.data.get(key);
    return raw === undefined ? undefined : (JSON.parse(raw) as T);
  }
  async set<T>(key: string, value: T): Promise<void> {
    this.data.set(key, JSON.stringify(value));
  }
  async list(prefix: string): Promise<string[]> {
    return [...this.data.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
  async delete(key: string): Promise<void> {
    this.data.delete(key);
  }
  async getBytes(_key: string): Promise<Uint8Array | undefined> {
    throw new NotImplemented(2, "MemoryStore.getBytes (node N1)");
  }
  async setBytes(_key: string, _bytes: Uint8Array): Promise<void> {
    throw new NotImplemented(2, "MemoryStore.setBytes (node N1)");
  }
}

// TODO(lane2): BlobsStore backed by @netlify/blobs getStore(); fall back to MemoryStore when Blobs is unavailable.
let singleton: Store | undefined;
export function getStore(): Store {
  singleton ??= new MemoryStore();
  return singleton;
}
