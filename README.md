# web-idb-kv

Zero-dependency typed IndexedDB key-value store with TTL expiry, namespaces, and batch operations.
Written in TypeScript for browser-first web applications and edge runtimes, it runs locally and its test suite is fully testable offline.

## Problem

Browser storage code mixes async IndexedDB boilerplate with expiry logic. This KV layer provides typed namespaces, TTL, and batch helpers over a pluggable adapter.

## Quickstart

1. Install:

```bash
npm install
```

2. Use the store:

```ts
import { TypedKv, createIdbKvAdapter } from 'web-idb-kv';

const kv = new TypedKv<string>(createIdbKvAdapter('app'), 'prefs');
await kv.set('theme', 'dark', 60_000);
console.log(await kv.get('theme'));
```

3. Run checks:

```bash
npm run lint && npm test && npm run build
```

## Architecture

`TypedKv` handles expiry and batching over a `KvAdapter`. `createIdbKvAdapter` persists compound `namespace + key` records in one object store. `MemoryKvAdapter` keeps tests offline and deterministic.

## Usage

```ts
await kv.setMany([['a', 1], ['b', 2]]);
const values = await kv.getMany(['a', 'b']);
```

Exports are `TypedKv`, `createKv`, `createIdbKvAdapter`, and `MemoryKvAdapter`.

## License

Apache-2.0. See [LICENSE](LICENSE).
