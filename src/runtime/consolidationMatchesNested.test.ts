import { DEFAULT_DEDUP_THRESHOLDS, type DedupThresholds, type MatchSets, type MemoryEntry } from "@memory/index";
import { buildMatchSets, nestedThresholds } from "./consolidationMatches";
import type { VectorHost } from "./hostPorts";

const TYPES = ["fact", "event", "relationship"];

const seeded = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
};

const makeGroup = (seed: number) => {
  const random = seeded(seed);
  const size = 8 + Math.floor(random() * 10);
  const entries = Array.from({ length: size }, (_, index) => ({ id: `m${index}`, text: `row ${seed} ${index}`, type: TYPES[Math.floor(random() * TYPES.length)], tier: "facts", createdAt: index }) as unknown as MemoryEntry);
  const sim = entries.map(() => entries.map(() => 0));
  for (let i = 0; i < size; i += 1) {
    sim[i][i] = 1;
    for (let j = i + 1; j < size; j += 1) {
      const roll = random();
      const value = roll < 0.6 ? roll * 0.8 : roll < 0.8 ? 0.55 + random() * 0.27 : roll < 0.9 ? 0.82 + random() * 0.06 : 0.88 + random() * 0.12;
      sim[i][j] = value;
      sim[j][i] = value;
    }
  }
  return { entries, sim };
};

const countingHost = (entries: MemoryEntry[], sim: number[][]) => {
  const calls = { query: 0 };
  const host: VectorHost = {
    source: "transformers",
    capabilityState: async () => "present",
    vectorInsert: async () => undefined,
    vectorQuery: async (_collection, text, _top, threshold) => {
      calls.query += 1;
      const row = entries.findIndex((entry) => entry.text === text);
      return sim[row].flatMap((value, index) => (value >= threshold ? [{ index, text: entries[index].text }] : []));
    },
    vectorPurge: async () => undefined,
  };
  return { host, calls };
};

const reference = (entries: MemoryEntry[], sim: number[][], thresholds: DedupThresholds): MatchSets => {
  const dup: Set<number>[] = [];
  const sameTopic: Set<number>[] = [];
  entries.forEach((entry, i) => {
    const dupSet = new Set<number>();
    const sameSet = new Set<number>();
    entries.forEach((other, j) => {
      if (j === i) return;
      const sameType = other.type === entry.type;
      if (sim[i][j] >= (sameType ? thresholds.cosineDup : thresholds.cosineCrossDup)) dupSet.add(j);
      else if (sameType && sim[i][j] >= thresholds.cosineSameTopic) sameSet.add(j);
    });
    dup.push(dupSet);
    sameTopic.push(sameSet);
  });
  return { dup, sameTopic };
};

const sorted = (sets: MatchSets) => ({ dup: sets.dup.map((set) => [...set].sort()), sameTopic: sets.sameTopic.map((set) => [...set].sort()) });

describe("v3.0 38 H7: nested vector thresholds", () => {
  it("50 groups: the same match sets as three queries a row, with fewer queries", async () => {
    let nested = 0;
    let flat = 0;
    for (let seed = 1; seed <= 50; seed += 1) {
      const { entries, sim } = makeGroup(seed);
      const { host, calls } = countingHost(entries, sim);
      expect(sorted(await buildMatchSets(host, entries))).toEqual(sorted(reference(entries, sim, DEFAULT_DEDUP_THRESHOLDS)));
      nested += calls.query;
      flat += entries.length * 3;
    }
    expect(nested).toBeLessThan(flat);
  });

  it("a row with no other row in the same-topic band asks one query, not three", async () => {
    const entries = [0, 1].map((index) => ({ id: `m${index}`, text: `row ${index}`, type: "fact" }) as unknown as MemoryEntry);
    const { host, calls } = countingHost(entries, [[1, 0.1], [0.1, 1]]);
    expect(sorted(await buildMatchSets(host, entries))).toEqual({ dup: [[], []], sameTopic: [[], []] });
    expect(calls.query).toBe(2);
  });

  it("thresholds out of order fall back to every query", async () => {
    const thresholds = { ...DEFAULT_DEDUP_THRESHOLDS, cosineSameTopic: 0.9 };
    expect(nestedThresholds(DEFAULT_DEDUP_THRESHOLDS)).toBe(true);
    expect(nestedThresholds(thresholds)).toBe(false);
    const { entries, sim } = makeGroup(7);
    const { host, calls } = countingHost(entries, sim);
    expect(sorted(await buildMatchSets(host, entries, thresholds))).toEqual(sorted(reference(entries, sim, thresholds)));
    expect(calls.query).toBe(entries.length * 3);
  });
});
