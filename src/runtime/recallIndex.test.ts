jest.mock("@services/STAPI", () => ({}));

import type { MemoryEntry } from "@memory/types";
import { recallBand } from "./chapterKit";
import { indexedRecallBand, recallCollectionOf, textHash, type IndexedVectorHost, type RecallIndex } from "./recallIndex";

type Item = { hash: number; text: string; index: number };

const words = (text: string) => new Set(text.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 3));

const fakeStore = () => {
  const collections = new Map<string, Map<number, Item>>();
  const calls = { list: 0, insert: 0, inserted: 0, query: 0, purge: 0, topK: [] as number[] };
  const host: IndexedVectorHost = {
    source: "transformers",
    capabilityState: jest.fn(async () => "present" as const),
    vectorList: jest.fn(async (collection: string) => { calls.list += 1; return [...(collections.get(collection)?.keys() ?? [])]; }),
    vectorInsert: jest.fn(async (collection: string, items: Item[]) => {
      calls.insert += 1;
      calls.inserted += items.length;
      const stored = collections.get(collection) ?? new Map<number, Item>();
      items.forEach((item) => stored.set(item.hash, item));
      collections.set(collection, stored);
    }),
    vectorQuery: jest.fn(async (collection: string, text: string, topK: number) => {
      calls.query += 1;
      calls.topK.push(topK);
      const asked = words(text);
      return [...(collections.get(collection)?.values() ?? [])].filter((item) => [...words(item.text)].some((word) => asked.has(word))).slice(0, topK).map((item) => ({ index: item.index, text: item.text }));
    }),
    vectorPurge: jest.fn(async (collection: string) => { calls.purge += 1; collections.delete(collection); }),
  };
  return { host, calls, collections };
};

const entry = (id: string, text: string) => ({ id, text, entities: [], foldedInto: "arrival#1" }) as unknown as MemoryEntry;

const archive = [
  entry("a1", "Ronan swore an oath to the guild"),
  entry("a2", "Ronan lost his left hand to the wyrm"),
  entry("a3", "the quartermaster owes the guild silver"),
  entry("a4", "the ferry leaves the harbour at dawn"),
];

const part = (text: string, weight: number) => ({ text, weight });

describe("plan 75 D1: archive recall embeds each archived memory once per chat, not once per drafted member", () => {
  it("gives the same band as the per-call temporary collection", async () => {
    const parts = [part("where did the wyrm take his hand", 0.5), part("the guild wants its silver", 0.35), part("reach the harbour", 0.15)];
    const temporary = fakeStore();
    const expected = await recallBand(temporary.host, parts, archive);
    const indexed = fakeStore();
    const { band } = await indexedRecallBand(indexed.host, null, recallCollectionOf("chat-a", "transformers"), parts, archive);
    expect(band).toEqual(expected);
    expect(temporary.calls.purge).toBe(1);
    expect(indexed.calls.purge).toBe(0);
  });

  it("a round of drafted members inserts the archive once and asks only the query texts it has not asked yet", async () => {
    const { host, calls } = fakeStore();
    const collection = recallCollectionOf("chat-a", "transformers");
    const first = await indexedRecallBand(host, null, collection, [part("the wyrm attacked", 0.4), part("the player asks about the oath", 0.45), part("reach the harbour", 0.15)], archive);
    expect(calls.inserted).toBe(archive.length);
    expect(calls.query).toBe(3);
    const second = await indexedRecallBand(host, first.index, collection, [part("the player asks about the oath", 0.4), part("Ronan answers about the guild", 0.45), part("reach the harbour", 0.15)], archive);
    expect(calls.inserted).toBe(archive.length);
    expect(calls.list).toBe(1);
    expect(calls.query).toBe(4);
    expect(second.band.get("a1")).toBeCloseTo(0.85);
    expect(calls.topK.every((topK) => topK === archive.length)).toBe(true);
  });

  it("a reload reads the saved hashes back and embeds nothing again; a new archived memory is the only insert and clears the query cache", async () => {
    const { host, calls } = fakeStore();
    const collection = recallCollectionOf("chat-a", "transformers");
    const parts = [part("the guild oath", 1)];
    await indexedRecallBand(host, null, collection, parts, archive);
    const reloaded = await indexedRecallBand(host, null, collection, parts, archive);
    expect(calls.inserted).toBe(archive.length);
    expect(calls.list).toBe(2);
    const grown = [...archive, entry("a5", "Ronan fears the guild")];
    const after = await indexedRecallBand(host, reloaded.index, collection, parts, grown);
    expect(calls.inserted).toBe(archive.length + 1);
    expect(after.band.has("a5")).toBe(true);
    expect(calls.query).toBe(3);
  });

  it("matches by text, so two entries with the same words share one stored vector and both count", async () => {
    const { host, calls } = fakeStore();
    const twins = [entry("t1", "the guild oath"), entry("t2", "the guild oath")];
    const { band } = await indexedRecallBand(host, null, recallCollectionOf("chat-b", "transformers"), [part("guild", 1)], twins);
    expect(calls.inserted).toBe(1);
    expect([band.get("t1"), band.get("t2")]).toEqual([1, 1]);
  });

  it("another chat or another vector source is another collection; a held index for one chat is never reused for the other", async () => {
    expect(recallCollectionOf("chat-a", "transformers")).not.toBe(recallCollectionOf("chat-b", "transformers"));
    expect(recallCollectionOf("chat-a", "transformers")).not.toBe(recallCollectionOf("chat-a", "ollama"));
    const { host, calls } = fakeStore();
    const held: RecallIndex = { collection: recallCollectionOf("chat-a", "transformers"), saved: new Set(archive.map((row) => textHash(row.text))), matches: new Map() };
    await indexedRecallBand(host, held, recallCollectionOf("chat-b", "transformers"), [part("guild", 1)], archive);
    expect(calls.list).toBe(1);
    expect(calls.inserted).toBe(archive.length);
  });
});
