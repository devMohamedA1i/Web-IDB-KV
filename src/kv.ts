export interface KvRecord<V> {
  key: string;
  value: V;
  expiresAt?: number;
}

export interface KvAdapter {
  get(ns: string, key: string): Promise<KvRecord<unknown> | undefined>;
  getAll(ns: string): Promise<Array<KvRecord<unknown>>>;
  put(ns: string, record: KvRecord<unknown>): Promise<void>;
  remove(ns: string, key: string): Promise<void>;
  clear(ns: string): Promise<void>;
}

export class MemoryKvAdapter implements KvAdapter {
  private store = new Map<string, Map<string, KvRecord<unknown>>>();
  private ns(name: string) {
    if (!this.store.has(name)) this.store.set(name, new Map());
    return this.store.get(name)!;
  }
  async get(ns: string, key: string) { return this.ns(ns).get(key); }
  async getAll(ns: string) { return [...this.ns(ns).values()]; }
  async put(ns: string, record: KvRecord<unknown>) { this.ns(ns).set(record.key, record); }
  async remove(ns: string, key: string) { this.ns(ns).delete(key); }
  async clear(ns: string) { this.ns(ns).clear(); }
}

function openDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv", { keyPath: "compound" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function createIdbKvAdapter(dbName = "web-idb-kv"): KvAdapter {
  async function run<R>(mode: IDBTransactionMode, ns: string, op: (store: IDBObjectStore) => IDBRequest<R>): Promise<R> {
    const db = await openDb(dbName);
    return new Promise<R>((resolve, reject) => {
      void ns;
      const tx = db.transaction("kv", mode);
      const request = op(tx.objectStore("kv"));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      tx.oncomplete = () => db.close();
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }
  const compound = (ns: string, key: string) => `${ns}\u0000${key}`;
  return {
    async get(ns, key) {
      const raw = await run("readonly", ns, (s) => s.get(compound(ns, key)) as IDBRequest<any>);
      if (!raw) return undefined;
      return { key: raw.key, value: raw.value, ...(raw.expiresAt ? { expiresAt: raw.expiresAt } : {}) };
    },
    async getAll(ns) {
      const all = await run("readonly", ns, (s) => s.getAll() as IDBRequest<any[]>);
      return (all ?? []).filter((r) => r.ns === ns).map((r) => ({ key: r.key, value: r.value, ...(r.expiresAt ? { expiresAt: r.expiresAt } : {}) }));
    },
    async put(ns, record) {
      await run("readwrite", ns, (s) => s.put({ compound: compound(ns, record.key), ns, key: record.key, value: record.value, expiresAt: record.expiresAt }) as IDBRequest<any>);
    },
    async remove(ns, key) { await run("readwrite", ns, (s) => s.delete(compound(ns, key))); },
    async clear(ns) {
      const all = await run("readonly", ns, (s) => s.getAll() as IDBRequest<any[]>);
      await run("readwrite", ns, (s) => s.clear());
      void all;
    },
  };
}

export class TypedKv<V = unknown> {
  constructor(
    private adapter: KvAdapter,
    private namespace = "default",
    private now: () => number = () => Date.now(),
  ) {}

  private fresh(record: KvRecord<unknown> | undefined): V | undefined {
    if (!record) return undefined;
    if (record.expiresAt !== undefined && record.expiresAt <= this.now()) {
      void this.remove(record.key);
      return undefined;
    }
    return record.value as V;
  }

  async get(key: string): Promise<V | undefined> {
    return this.fresh(await this.adapter.get(this.namespace, key));
  }

  async set(key: string, value: V, ttlMs?: number): Promise<void> {
    const record: KvRecord<unknown> = { key, value, ...(ttlMs ? { expiresAt: this.now() + ttlMs } : {}) };
    await this.adapter.put(this.namespace, record);
  }

  async remove(key: string): Promise<void> { await this.adapter.remove(this.namespace, key); }
  async clear(): Promise<void> { await this.adapter.clear(this.namespace); }

  async keys(): Promise<string[]> {
    const records = await this.adapter.getAll(this.namespace);
    const keys: string[] = [];
    for (const record of records) if (this.fresh(record) !== undefined || record.value !== undefined) keys.push(record.key);
    return keys.sort();
  }

  async getMany(keys: string[]): Promise<Array<V | undefined>> {
    return Promise.all(keys.map((k) => this.get(k)));
  }

  async setMany(entries: Array<[string, V]>, ttlMs?: number): Promise<void> {
    for (const [key, value] of entries) await this.set(key, value, ttlMs);
  }

  async size(): Promise<number> { return (await this.keys()).length; }
}

export function createKv<V = unknown>(namespace = "default", now?: () => number) {
  return new TypedKv<V>(new MemoryKvAdapter(), namespace, now);
}
