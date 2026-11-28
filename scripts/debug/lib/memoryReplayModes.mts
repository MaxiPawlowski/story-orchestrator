// v3.0 66 stage 3 replay modes, the pure half: recorded read windows (S3-1), scene-end promotion (S3-6), store eviction (C4/K5).
// No fs, no model: callers inject the product functions and the transport.

import { scoreAnswers, type EvalSet, type MemoryRow } from './memoryEval.mts';

export interface ReadWindow { session: string; index: number; at: number; messageId: number; window: { from: number; to: number }; scope: string[] }

export const readKey = (read: Pick<ReadWindow, 'session' | 'index'>): string => `${read.session.replace(/[\\/]/g, '_')}@read${read.index}`;

/** Every recorded read audit with a window (prompt or not), in journal order. */
export function readWindows(session: string, journal: ReadonlyArray<Record<string, any>>): ReadWindow[] {
  return journal.filter((line) => line.kind === 'audit' && line.detail && typeof line.detail === 'object' && line.detail.window)
    .map((line, index) => ({ session, index, at: Date.parse(line.at), messageId: Number(line.messageId ?? line.detail.window.to), window: { from: Number(line.detail.window.from), to: Number(line.detail.window.to) },
      scope: Array.isArray(line.detail.scope) ? line.detail.scope.map(String) : [] }));
}

export const covers = (read: Pick<ReadWindow, 'window'>, messageId: number): boolean => read.window.from <= messageId && read.window.to >= messageId;

/** The reads a window needs: every read whose window holds one of the window's labelled messages. */
export function readsForWindow(reads: readonly ReadWindow[], labelMessages: readonly number[]): ReadWindow[] {
  return reads.filter((read) => labelMessages.some((messageId) => covers(read, messageId)));
}

/** A spread pilot: every k-th window of the set, k chosen so `n` remain. */
export const pilotWindows = <T,>(windows: readonly T[], n: number): T[] => (n >= windows.length ? [...windows] : Array.from({ length: n }, (_, at) => windows[Math.floor((at * windows.length) / n)]));

type LabelSet = Pick<EvalSet, 'facts' | 'negatives'>;

/**
 * S3-1 scoring: each label is scored on the union of the answers of the reads covering ITS message (Astra §1: per label, not per
 * window). The set is rewritten so each label is its own item, then scored by the stage 1 `scoreAnswers`.
 */
export function scoreUnion(set: LabelSet & { windows: Array<{ item: string; session: string }> }, reads: readonly ReadWindow[], rowsOf: (read: ReadWindow) => MemoryRow[] | null) {
  const sessionOf = new Map(set.windows.map((window) => [window.item, window.session]));
  const rowsFor = (item: string, messageId: number) => reads.filter((read) => read.session === sessionOf.get(item) && covers(read, messageId)).flatMap((read) => rowsOf(read) ?? []);
  const facts = set.facts.map((label) => ({ ...label, item: label.id }));
  const negatives = set.negatives.map((label) => ({ ...label, item: label.id }));
  const rows = new Map<string, MemoryRow[]>([...set.facts, ...set.negatives].map((label) => [label.id, rowsFor(label.item, label.messageId)]));
  const covered = (label: { item: string; messageId: number }) => reads.some((read) => read.session === sessionOf.get(label.item) && covers(read, label.messageId) && rowsOf(read) !== null);
  const score = scoreAnswers({ facts, negatives } as LabelSet, rows);
  return { ...score, uncovered: set.facts.filter((label) => !covered(label)).length, uncoveredDurable: set.facts.filter((label) => label.durable && !covered(label)).length };
}

export interface PairedDiff { a: number; b: number; of: number; diff: number; ci95: [number, number]; up: number; down: number; signP: number }

const binomTwoSided = (k: number, n: number): number => {
  if (!n) return 1;
  const pmf = (i: number) => { let c = 1; for (let j = 0; j < i; j += 1) c = (c * (n - j)) / (j + 1); return c / 2 ** n; };
  const low = Math.min(k, n - k);
  let p = 0;
  for (let i = 0; i <= low; i += 1) p += pmf(i);
  return Math.min(1, 2 * p);
};

/** Paired label comparison with a window bootstrap (10,000 draws, fixed seed) and an exact sign test, as stage 1/2. */
export function pairedDiff(labels: ReadonlyArray<{ id: string; item: string }>, hitA: (id: string) => boolean, hitB: (id: string) => boolean, draws = 10000): PairedDiff {
  const items = [...new Set(labels.map((label) => label.item))];
  const byItem = new Map(items.map((item) => [item, labels.filter((label) => label.item === item)]));
  const a = labels.filter((label) => hitA(label.id)).length;
  const b = labels.filter((label) => hitB(label.id)).length;
  const up = labels.filter((label) => hitA(label.id) && !hitB(label.id)).length;
  const down = labels.filter((label) => hitB(label.id) && !hitA(label.id)).length;
  let seed = 66;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const diffs: number[] = [];
  for (let draw = 0; draw < draws; draw += 1) {
    let x = 0; let y = 0; let n = 0;
    for (let k = 0; k < items.length; k += 1) {
      const pick = byItem.get(items[Math.floor(rand() * items.length)]) ?? [];
      for (const label of pick) { n += 1; x += hitA(label.id) ? 1 : 0; y += hitB(label.id) ? 1 : 0; }
    }
    diffs.push(n ? (x - y) / n : 0);
  }
  diffs.sort((left, right) => left - right);
  const round = (value: number) => Number(value.toFixed(3));
  const of = labels.length;
  return { a: round(a / Math.max(1, of)), b: round(b / Math.max(1, of)), of, diff: round((a - b) / Math.max(1, of)), ci95: [round(diffs[Math.floor(draws * 0.025)]), round(diffs[Math.floor(draws * 0.975)])], up, down, signP: round(binomTwoSided(Math.min(up, down), up + down)) };
}

export interface SceneEnd { session: string; at: number; from: number; to: number; summaryId: string }

/** Scene ends of a recorded session: each scene summary row closes the scene that began after the previous one. */
export function sceneEnds(session: string, entries: ReadonlyArray<{ id: string; tier: string; messageId?: number }>, at: (row: { id: string; tier: string; messageId?: number }) => number): SceneEnd[] {
  const summaries = entries.filter((row) => row.tier === 'scene_history' && typeof row.messageId === 'number').map((row) => ({ row, t: at(row) })).sort((left, right) => left.t - right.t);
  return summaries.map(({ row, t }, index) => ({ session, at: t, from: index ? Number(summaries[index - 1].row.messageId) + 1 : 0, to: Number(row.messageId), summaryId: row.id }));
}

export const SCENE_END_RULES = [
  'A scene of a roleplay has just ended. Below are the notes kept for this session only (they expire), each with an id, and the scene transcript.',
  'Pick the notes that will still matter for the rest of the story (a lasting fact about a person, place, object, bond or past event) and should become established facts.',
  'Never pick a note that is only what a character says, believes, suspects or tells another in private: it stays a session note.',
  'Never pick a passing detail of this scene (a pose, the weather, who stood where).',
  'Answer with one line per picked note, exactly PROMOTE m<n>, and nothing else. If none qualify, answer NONE.',
].join('\n');

export function sceneEndPrompt(rows: ReadonlyArray<{ text: string }>, transcript: string): string {
  return [SCENE_END_RULES, '', 'Notes:', ...rows.map((row, index) => `m${index + 1}: ${row.text}`), '', 'Transcript:', transcript].join('\n');
}

/** Ids only (Astra: selection first, no merged prose): every `PROMOTE m<n>` naming an offered note, once. */
export function promotedIndexes(reply: string, offered: number, clean: (raw: string) => string = (raw) => raw): number[] {
  const seen = new Set<number>();
  for (const match of clean(reply).matchAll(/^\s*PROMOTE\s+m(\d+)\s*$/gim)) {
    const n = Number(match[1]);
    if (n >= 1 && n <= offered) seen.add(n - 1);
  }
  return [...seen].sort((left, right) => left - right);
}

export interface StoreRow { id: string; tier: string; text: string; entities?: string[]; expiration?: string; messageId?: number; foldedInto?: string; [key: string]: unknown }

export interface StoreOps<T extends StoreRow> {
  add: (entries: T[], incoming: T[], range: { from: number; to: number }) => T[];
  evict: (entries: T[], tier: string, cap: number, at: { messageId: number; boundary: number }) => T[];
  isEvicted: (entry: T) => boolean;
  recall: (entries: T[], query: string, entity: string, boundary: number) => string[];
}

export interface StoreReplayResult {
  writes: number;
  facts: { written: number; evicted: number; archived: number; lost: number; eligible: number; recalled: number };
  evictions: Array<{ id: string; boundary: number; archived: boolean; entity: string | null; recalled: boolean | null }>;
}

/**
 * C4/K5: the session's rows written back in store order through the product's add + retention eviction, with a facts-tier inflow
 * variant (`retier`). An eviction is "archived" when the row is still in the store as an archive row at the end; an evicted row
 * with an entity is "eligible" and "recalled" when an entity query returns it in the top RECALL_LIMIT.
 */
export function replayStore<T extends StoreRow>(rows: ReadonlyArray<{ row: T; boundary: number }>, ops: StoreOps<T>, caps: Record<string, number>, retier: (row: T) => T = (row) => row): StoreReplayResult {
  let entries: T[] = [];
  const evictedAt = new Map<string, number>();
  let writes = 0;
  let factsWritten = 0;
  for (const { row, boundary } of rows) {
    const next = retier(row);
    const before = new Set(entries.filter(ops.isEvicted).map((entry) => entry.id));
    entries = ops.add(entries, [next], { from: Number(next.messageId ?? 0), to: Number(next.messageId ?? 0) });
    writes += 1;
    if (next.tier === 'facts' && entries.some((entry) => entry.id === next.id)) factsWritten += 1;
    for (const [tier, cap] of Object.entries(caps)) entries = ops.evict(entries, tier, cap, { messageId: Number(next.messageId ?? 0), boundary });
    entries.filter((entry) => ops.isEvicted(entry) && !before.has(entry.id) && entry.tier === 'facts').forEach((entry) => evictedAt.set(entry.id, boundary));
  }
  const last = rows.length ? rows[rows.length - 1].boundary : 0;
  const evictions = [...evictedAt].map(([id, boundary]) => {
    const kept = entries.find((entry) => entry.id === id && ops.isEvicted(entry));
    const entity = (kept?.entities ?? rows.find((item) => item.row.id === id)?.row.entities ?? [])[0] ?? null;
    const recalled = kept && entity ? ops.recall(entries, `What do we know about ${entity}?`, entity, last).includes(id) : null;
    return { id, boundary, archived: Boolean(kept), entity, recalled };
  });
  return {
    writes,
    facts: { written: factsWritten, evicted: evictions.length, archived: evictions.filter((row) => row.archived).length, lost: evictions.filter((row) => !row.archived).length,
      eligible: evictions.filter((row) => row.recalled !== null).length, recalled: evictions.filter((row) => row.recalled === true).length },
    evictions,
  };
}
