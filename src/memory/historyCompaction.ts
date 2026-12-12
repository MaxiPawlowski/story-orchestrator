export const COMPACTION_HIGH_SHARE = 0.75;
export const COMPACTION_LOW_SHARE = 0.5;
export const COMPACTION_KEEP_MESSAGES = 12;
export const COMPACTION_ROOM_HIGH_SHARE = 0.85;
export const COMPACTION_ROOM_LOW_SHARE = 0.55;

export interface CompactionBand {
  high: number;
  low: number;
  keep: number;
}

export interface CompactionEntry {
  id: number;
  cost: number;
  player?: boolean;
}

export interface CompactionPlan {
  cutId: number;
  dropped: number;
  tokens: number;
  clamped: boolean;
}

export const historyRoom = (contextTokens: number, headTokens: number | null): number =>
  (headTokens !== null && Number.isFinite(headTokens) && headTokens > 0 ? Math.max(0, contextTokens - headTokens) : contextTokens);

export const compactionBand = (contextTokens: number, headTokens: number | null = null): CompactionBand | null => {
  if (!Number.isFinite(contextTokens) || contextTokens <= 0) return null;
  const room = historyRoom(contextTokens, headTokens);
  return {
    high: Math.floor(Math.min(contextTokens * COMPACTION_HIGH_SHARE, room * COMPACTION_ROOM_HIGH_SHARE)),
    low: Math.floor(Math.min(contextTokens * COMPACTION_LOW_SHARE, room * COMPACTION_ROOM_LOW_SHARE)),
    keep: COMPACTION_KEEP_MESSAGES,
  };
};

export function compactionCut(costs: readonly number[], band: CompactionBand): number {
  let cut = 0;
  let held = 0;
  costs.forEach((cost, index) => {
    held += cost;
    if (held <= band.high) return;
    while (cut < index + 1 - band.keep && held > band.low) {
      held -= costs[cut];
      cut += 1;
    }
    if (held <= band.high) return;
    while (cut < index && held > band.low) {
      held -= costs[cut];
      cut += 1;
    }
  });
  return cut;
}

export function planCompaction(entries: readonly CompactionEntry[], band: CompactionBand, ceiling: number): CompactionPlan | null {
  const planned = compactionCut(entries.map((entry) => entry.cost), band);
  let cut = planned;
  while (cut > 0 && entries[cut - 1].id > ceiling) cut -= 1;
  const clamped = cut < planned;
  let turn = cut;
  while (turn > 0 && turn < entries.length && !entries[turn].player) turn -= 1;
  if (turn > 0 && turn < entries.length) cut = turn;
  if (cut <= 0 || cut >= entries.length) return null;
  const tokens = entries.slice(0, cut).reduce((sum, entry) => sum + entry.cost, 0);
  return { cutId: entries[cut].id, dropped: cut, tokens, clamped };
}
