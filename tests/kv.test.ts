import { describe, expect, it } from "vitest";
import { MemoryKvAdapter, TypedKv } from "../src/kv";

describe("TypedKv", () => {
  it("sets, gets, and namespaces values", async () => {
    const adapter = new MemoryKvAdapter();
    const a = new TypedKv<string>(adapter, "a");
    const b = new TypedKv<string>(adapter, "b");
    await a.set("k", "one");
    await b.set("k", "two");
    expect(await a.get("k")).toBe("one");
    expect(await b.get("k")).toBe("two");
  });

  it("expires values by ttl", async () => {
    let now = 1000;
    const kv = new TypedKv<number>(new MemoryKvAdapter(), "ns", () => now);
    await kv.set("n", 42, 100);
    expect(await kv.get("n")).toBe(42);
    now += 101;
    expect(await kv.get("n")).toBeUndefined();
  });

  it("batches many operations", async () => {
    const kv = new TypedKv<number>(new MemoryKvAdapter());
    await kv.setMany([["a", 1], ["b", 2]]);
    expect(await kv.getMany(["a", "missing", "b"])).toEqual([1, undefined, 2]);
    expect(await kv.keys()).toEqual(["a", "b"]);
  });
});
