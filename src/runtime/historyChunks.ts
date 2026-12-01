export const CHUNK_SHARE = 0.2;
export const CAPACITY_MARGIN = 0.03;
export const CAPACITY_SAMPLES = 6;
export const ROW_OVERHEAD = 8;
export const PROBE_MIN_CHARS = 24;
export const PROBE_CHARS = 96;
export const SNAP_SHARE = 0.5;

export interface ChunkRow {
  cost: number;
  ignored: boolean;
  player: boolean;
  id: number | null;
}

export interface ChunkInput {
  capacity: number | null;
  chunk: number;
  ceiling: number | null;
}

export interface ChunkPlan {
  floor: number;
  grid: number[];
  remainder: number;
  fits: boolean;
  clamped: boolean;
}

export const chunkTokens = (contextTokens: number): number | null =>
  (Number.isFinite(contextTokens) && contextTokens > 0 ? Math.max(1, Math.floor(contextTokens * CHUNK_SHARE)) : null);

export const rowCost = (text: string, estimate: (text: string) => number): number => estimate(text) + ROW_OVERHEAD;

const prefixSums = (rows: readonly ChunkRow[]): number[] => {
  const sums = [0];
  rows.forEach((row, index) => sums.push(sums[index] + row.cost));
  return sums;
};

export function chunkGrid(rows: readonly ChunkRow[], chunk: number): number[] {
  if (!(chunk > 0)) return [0];
  const sums = prefixSums(rows);
  const grid = [0];
  let mark = chunk;
  for (let index = 1; index < rows.length; index += 1) {
    if (sums[index] < mark) continue;
    let point = -1;
    let ahead = index;
    for (; ahead < rows.length && sums[ahead] < mark + chunk * SNAP_SHARE; ahead += 1) {
      if (rows[ahead].player) {
        point = ahead;
        break;
      }
    }
    if (point < 0 && ahead >= rows.length) break;
    if (point < 0) point = index;
    grid.push(point);
    while (mark <= sums[point]) mark += chunk;
    index = point;
  }
  return grid;
}

const remainders = (rows: readonly ChunkRow[]): number[] => {
  const tail = new Array<number>(rows.length + 1).fill(0);
  for (let index = rows.length - 1; index >= 0; index -= 1) tail[index] = tail[index + 1] + (rows[index].ignored ? 0 : rows[index].cost);
  return tail;
};

export function droppableEnd(rows: readonly ChunkRow[], ceiling: number | null): number {
  if (ceiling === null || ceiling < 0) return 0;
  const past = rows.findIndex((row) => row.id !== null && row.id > ceiling);
  return past < 0 ? rows.length : past;
}

export function planChunks(rows: readonly ChunkRow[], input: ChunkInput): ChunkPlan {
  const grid = chunkGrid(rows, input.chunk);
  const tail = remainders(rows);
  const capacity = input.capacity;
  if (capacity === null || !(capacity > 0)) return { floor: 0, grid, remainder: tail[0], fits: true, clamped: false };
  const limit = droppableEnd(rows, input.ceiling);
  const allowed = grid.filter((point) => point <= limit && point < rows.length);
  const fitting = allowed.find((point) => tail[point] <= capacity);
  if (fitting !== undefined) return { floor: fitting, grid, remainder: tail[fitting], fits: true, clamped: false };
  const floor = allowed[allowed.length - 1] ?? 0;
  const reachable = grid.some((point) => point > limit && point < rows.length && tail[point] <= capacity);
  return { floor, grid, remainder: tail[floor], fits: false, clamped: reachable };
}

export const probeOf = (text: string): string | null => {
  const trimmed = text.trim();
  return trimmed.length >= PROBE_MIN_CHARS ? trimmed.slice(0, PROBE_CHARS) : null;
};

export function firstMissing(history: string, probes: ReadonlyArray<string | null>): number | null {
  let cursor = history.length;
  for (let index = probes.length - 1; index >= 0; index -= 1) {
    const probe = probes[index];
    if (probe === null) continue;
    const at = cursor < 0 ? -1 : history.lastIndexOf(probe, cursor);
    if (at < 0) return probes.slice(0, index).some((older) => older !== null && history.includes(older)) ? null : index;
    cursor = at - 1;
  }
  return null;
}

export function firstKept(rows: readonly ChunkRow[]): number {
  const index = rows.findIndex((row) => !row.ignored);
  return index < 0 ? rows.length : index;
}

export function overflowSample(rows: readonly ChunkRow[], missing: number | null): number | null {
  if (missing === null || missing < firstKept(rows)) return null;
  return remainders(rows)[missing + 1];
}

export function seedSample(rows: readonly ChunkRow[], lastInContext: number | null): number | null {
  if (lastInContext === null || !(lastInContext > 0)) return null;
  const first = rows.findIndex((row) => row.id !== null && row.id >= lastInContext);
  if (first <= firstKept(rows)) return null;
  return remainders(rows)[first];
}

export const addSample = (samples: readonly number[], sample: number | null): number[] =>
  (sample === null || !(sample > 0) ? [...samples] : [...samples, sample].slice(-CAPACITY_SAMPLES));

export const capacityOf = (samples: readonly number[]): number | null =>
  (samples.length ? Math.floor(Math.min(...samples) * (1 - CAPACITY_MARGIN)) : null);
