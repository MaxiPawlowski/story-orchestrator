import { addSample, capacityOf, chunkTokens, firstKept, firstMissing, overflowSample, planChunks, probeOf, rowCost, seedSample, type ChunkRow } from "./historyChunks";

const IGNORE = Symbol.for("ignore");
const KEYS = 32;
export const MIN_SAMPLE_CHUNKS = 2;

export type TrimRow = Record<string | symbol, unknown>;

export interface ChunkTrimDeps {
  enabled: () => boolean;
  chatId: () => string | null;
  member: () => number | null;
  live: () => readonly unknown[];
  estimate: (text: string) => number;
  withholds: (type: unknown) => boolean;
  lastInContext: () => number | null;
}

export interface ChunkTrimOutcome {
  key: string;
  floor: number;
  dropped: number;
  remainder: number;
  capacity: number | null;
  fits: boolean;
  clamped: boolean;
}

interface Pending {
  key: string;
  chatId: string;
  rows: TrimRow[];
  observe: boolean;
  chunk: number;
  context: number;
}

const textOf = (row: TrimRow): string => (typeof row.mes === "string" ? row.mes : "");
const extraOf = (row: TrimRow): unknown => row.extra;
const ignored = (row: TrimRow): boolean => {
  const extra = row.extra;
  return Boolean(extra && typeof extra === "object" && (extra as Record<symbol, unknown>)[IGNORE]);
};

export const keyOf = (chatId: string, member: number | null, contextTokens: number): string => `${chatId}:${member ?? "solo"}:${contextTokens}`;

export class ChunkTrim {
  private readonly samples = new Map<string, number[]>();
  private pending: Pending | null = null;
  private last: ChunkTrimOutcome | null = null;

  constructor(private readonly deps: ChunkTrimDeps) {}

  private chunkRows(rows: readonly TrimRow[]): ChunkRow[] {
    const ids = new Map<unknown, number>();
    this.deps.live().forEach((message, index) => {
      const extra = (message as { extra?: unknown } | null)?.extra;
      if (extra && typeof extra === "object") ids.set(extra, index);
    });
    return rows.map((row) => ({ cost: rowCost(textOf(row), this.deps.estimate), ignored: ignored(row), player: row.is_user === true, id: ids.get(extraOf(row)) ?? null }));
  }

  apply(rows: TrimRow[], type: unknown, contextTokens: number, readEnd: number | null): ChunkTrimOutcome | null {
    this.pending = null;
    const chatId = this.deps.chatId();
    const chunk = chunkTokens(contextTokens);
    if (!this.deps.enabled() || this.deps.withholds(type) || !chatId || chunk === null) return null;
    const key = keyOf(chatId, this.deps.member(), contextTokens);
    const shaped = this.chunkRows(rows);
    if (!this.samples.has(key)) this.remember(key, seedSample(shaped, this.deps.lastInContext()), chunk, contextTokens);
    const capacity = capacityOf(this.samples.get(key) ?? []);
    const plan = planChunks(shaped, { capacity, chunk, ceiling: readEnd });
    let dropped = 0;
    for (let index = firstKept(shaped); index < plan.floor; index += 1) {
      if (ignored(rows[index])) continue;
      const extra = rows[index].extra;
      rows[index] = { ...rows[index], extra: { ...(extra && typeof extra === "object" ? extra : {}), [IGNORE]: true } };
      dropped += 1;
    }
    this.pending = { key, chatId, rows, observe: type !== "continue", chunk, context: contextTokens };
    this.last = { key, floor: plan.floor, dropped, remainder: plan.remainder, capacity, fits: plan.fits, clamped: plan.clamped };
    return this.last;
  }

  observe(history: string | null, chatId: string | null): number | null {
    const pending = this.pending;
    this.pending = null;
    if (!pending || !pending.observe || !history || chatId !== pending.chatId) return null;
    const probes = pending.rows.map((row) => (ignored(row) ? null : probeOf(textOf(row))));
    const sample = overflowSample(this.chunkRows(pending.rows), firstMissing(history, probes));
    return this.remember(pending.key, sample, pending.chunk, pending.context) ? sample : null;
  }

  private remember(key: string, sample: number | null, chunk: number, context: number): boolean {
    if (sample === null || sample < chunk * MIN_SAMPLE_CHUNKS || sample > context) return false;
    const kept = this.samples.get(key) ?? [];
    this.samples.delete(key);
    this.samples.set(key, addSample(kept, sample));
    while (this.samples.size > KEYS) this.samples.delete(this.samples.keys().next().value as string);
    return true;
  }

  capacity(key: string): number | null {
    return capacityOf(this.samples.get(key) ?? []);
  }

  lastOutcome(): ChunkTrimOutcome | null {
    return this.last;
  }

  reset(): void {
    this.samples.clear();
    this.pending = null;
    this.last = null;
  }
}
