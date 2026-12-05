import { DEFAULT_DEDUP_THRESHOLDS, type QueryPart } from "@memory/index";
import type { MemoryEntry } from "@memory/types";
import { fnv1a } from "./hash";
import type { VectorHost } from "./hostPorts";

export const RECALL_COLLECTION_PREFIX = "so_recall_";
export const RECALL_QUERY_CACHE = 64;

export interface RecallIndex {
  collection: string;
  saved: Set<number>;
  matches: Map<string, Set<number>>;
}

export type IndexedVectorHost = VectorHost & { vectorList: NonNullable<VectorHost["vectorList"]> };

export const recallCollectionOf = (chatId: string, source: string): string => `${RECALL_COLLECTION_PREFIX}${fnv1a(`${source}\u0000${chatId}`)}`;

export const textHash = (text: string): number => Number.parseInt(fnv1a(text), 16);

export async function indexedRecallBand(
  host: IndexedVectorHost, current: RecallIndex | null, collection: string, parts: readonly QueryPart[], candidates: readonly MemoryEntry[],
): Promise<{ band: Map<string, number>; index: RecallIndex }> {
  const index: RecallIndex = current?.collection === collection ? current : { collection, saved: new Set(await host.vectorList(collection, host.source)), matches: new Map() };
  const missing = new Map<number, string>();
  for (const entry of candidates) {
    const hash = textHash(entry.text);
    if (!index.saved.has(hash)) missing.set(hash, entry.text);
  }
  if (missing.size) {
    await host.vectorInsert(collection, [...missing].map(([hash, text]) => ({ hash, text, index: 0 })), host.source);
    for (const hash of missing.keys()) index.saved.add(hash);
    index.matches.clear();
  }
  const band = new Map<string, number>();
  for (const part of parts) {
    let hit = index.matches.get(part.text);
    if (!hit) {
      const found = await host.vectorQuery(collection, part.text, index.saved.size, DEFAULT_DEDUP_THRESHOLDS.cosineSameTopic, host.source);
      hit = new Set(found.map((match) => textHash(match.text)));
      index.matches.set(part.text, hit);
      if (index.matches.size > RECALL_QUERY_CACHE) index.matches.delete(index.matches.keys().next().value as string);
    }
    for (const entry of candidates) if (hit.has(textHash(entry.text))) band.set(entry.id, (band.get(entry.id) ?? 0) + part.weight);
  }
  return { band, index };
}
