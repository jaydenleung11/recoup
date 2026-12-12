// lib/store.ts. Key-value store seam (Lane 2 owns). In-memory now; Lane 2 adds a Netlify Blobs implementation.
export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  list(prefix: string): Promise<string[]>;
  delete(key: string): Promise<void>;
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
}

// TODO(lane2): BlobsStore backed by @netlify/blobs getStore(); fall back to MemoryStore when Blobs is unavailable.
let singleton: Store | undefined;
export function getStore(): Store {
  singleton ??= new MemoryStore();
  return singleton;
}
