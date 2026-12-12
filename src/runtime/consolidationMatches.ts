import { buildJaccardMatchSets, candidatePairs, DEFAULT_DEDUP_THRESHOLDS, type DedupThresholds, type MatchSets, type MemoryEntry, type RelationLookup } from "@memory/index";
import { buildPairRequest, pairDecision, readPair, type JudgePairRelation } from "@judge/memory";
import { PAIR_CONCURRENCY, PAIR_MAX_PER_PASS, PAIR_TIMEOUT_MS } from "@judge/policy";
import type { JudgeRuntime } from "./judge";
import type { VectorHost } from "./hostPorts";
import { log } from "@utils/log";

// Candidate generation for consolidation: ST vectors when available, Jaccard otherwise. Moved out of
// the memory coordinator so the judged path fits its line budget.
export async function buildMatchSets(host: VectorHost, group: MemoryEntry[], thresholds: DedupThresholds = DEFAULT_DEDUP_THRESHOLDS): Promise<MatchSets> {
  return (await vectorMatchSets(host, group, thresholds)) ?? buildJaccardMatchSets(group, thresholds);
}

export async function buildConsolidationMatches(host: VectorHost, group: MemoryEntry[], widerJaccardSameTopic: number | null): Promise<{ matches: MatchSets; wider: MatchSets }> {
  const vectors = await vectorMatchSets(host, group, DEFAULT_DEDUP_THRESHOLDS);
  if (vectors) return { matches: vectors, wider: vectors };
  const matches = buildJaccardMatchSets(group, DEFAULT_DEDUP_THRESHOLDS);
  return { matches, wider: widerJaccardSameTopic === null ? matches : buildJaccardMatchSets(group, { ...DEFAULT_DEDUP_THRESHOLDS, jaccardSameTopic: widerJaccardSameTopic }) };
}

async function vectorMatchSets(host: VectorHost, group: MemoryEntry[], thresholds: DedupThresholds): Promise<MatchSets | null> {
  // Absence is a fact about the install, not a failure: asking the vectors API anyway
  // costs a probe, an insert and N queries before the same fallback, and logs a warning that reads
  // like a defect. An `error` still goes down that path, because a fault may not repeat.
  if ((await host.capabilityState("vectors")) === "absent") return null;
  const collectionId = `so_consol_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  try {
    await host.vectorInsert(collectionId, group.map((entry, index) => ({ hash: index, text: entry.text, index })), host.source);
    const queryAt = (text: string, threshold: number) => host.vectorQuery(collectionId, text, group.length, threshold, host.source).then((matches) => new Set(matches.map((match) => match.index)));
    const dup: Set<number>[] = [];
    const sameTopic: Set<number>[] = [];
    for (let i = 0; i < group.length; i += 1) {
      const bands = await rowBands(group, i, thresholds, queryAt);
      dup.push(bands.dup);
      sameTopic.push(bands.sameTopic);
    }
    return { dup, sameTopic };
  } catch (error) {
    log.warn("memory: vector consolidation unavailable, using keyword overlap", error);
    return null;
  } finally {
    try {
      await host.vectorPurge(collectionId);
    } catch (error) {
      log.warn("memory: the temporary vector collection could not be purged", error);
    }
  }
}

type QueryAt = (text: string, threshold: number) => Promise<Set<number>>;

const EMPTY = new Set<number>();

export const nestedThresholds = (thresholds: DedupThresholds): boolean =>
  thresholds.cosineSameTopic <= thresholds.cosineDup && thresholds.cosineSameTopic <= thresholds.cosineCrossDup;

const others = (matches: Set<number>, self: number): Set<number> => new Set([...matches].filter((index) => index !== self));

async function rowBands(group: MemoryEntry[], i: number, thresholds: DedupThresholds, queryAt: QueryAt): Promise<{ dup: Set<number>; sameTopic: Set<number> }> {
  const text = group[i].text;
  const nested = nestedThresholds(thresholds);
  const sameIdx = others(await queryAt(text, thresholds.cosineSameTopic), i);
  const hasType = (same: boolean, within: Set<number>) => [...within].some((j) => (group[j].type === group[i].type) === same);
  const dupSameIdx = !nested || sameIdx.size ? others(await queryAt(text, thresholds.cosineDup), i) : EMPTY;
  const crossWithin = thresholds.cosineCrossDup >= thresholds.cosineDup ? dupSameIdx : sameIdx;
  const dupCrossIdx = !nested || hasType(false, crossWithin) ? others(await queryAt(text, thresholds.cosineCrossDup), i) : EMPTY;
  const dupSet = new Set<number>();
  const sameSet = new Set<number>();
  for (let j = 0; j < group.length; j += 1) {
    if (j === i) continue;
    const sameType = group[j].type === group[i].type;
    if (sameType ? dupSameIdx.has(j) : dupCrossIdx.has(j)) dupSet.add(j);
    else if (sameType && sameIdx.has(j)) sameSet.add(j);
  }
  return { dup: dupSet, sameTopic: sameSet };
}

// One judged relation per candidate pair (dup band first, capped per pass). A pair the
// judge does not answer confidently is left out of the lookup, so the walk keeps today's decision.
export async function judgePairRelations(judge: JudgeRuntime, group: MemoryEntry[], matches: MatchSets, todays: MatchSets): Promise<RelationLookup> {
  const pairs = candidatePairs(group, matches).sort((left, right) => Number(right.dup) - Number(left.dup)).slice(0, PAIR_MAX_PER_PASS);
  const decisions = new Map<string, JudgePairRelation>();
  for (let start = 0; start < pairs.length; start += PAIR_CONCURRENCY) {
    await Promise.all(pairs.slice(start, start + PAIR_CONCURRENCY).map(async (pair) => {
      const result = await judge.ask("memoryPairs", buildPairRequest(pair.older.text, pair.newer.text), {
        timeoutMs: PAIR_TIMEOUT_MS,
        summarize: (answers): Record<string, number | string> => {
          const read = answers ? readPair(answers) : null;
          return read ? { relation: read.relation, confidence: read.confidence } : {};
        },
      });
      const decision = result.answers ? pairDecision(readPair(result.answers)) : null;
      if (decision) decisions.set(`${pair.older.id}>${pair.newer.id}`, decision);
    }));
  }
  const index = new Map(group.map((entry, position) => [entry.id, position]));
  const today = (olderId: string, newerId: string) => {
    const older = index.get(olderId) ?? -1;
    const newer = index.get(newerId) ?? -1;
    return todays.dup[newer]?.has(older) || todays.sameTopic[newer]?.has(older);
  };
  return (olderId, newerId) => decisions.get(`${olderId}>${newerId}`) ?? (today(olderId, newerId) ? null : "none");
}
