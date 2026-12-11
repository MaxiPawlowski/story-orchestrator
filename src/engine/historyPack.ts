import type { BoundaryLogEntry, EngineHistory, EngineState } from "./engine";

type Dict = Record<string, unknown>;

export interface Delta { r?: Dict; n?: Record<string, Delta>; d?: string[] }

export type StoredLogEntry = Omit<BoundaryLogEntry, "before" | "after" | "evaluated"> & {
  before?: EngineState;
  after?: EngineState;
  afterDelta?: Delta;
  evaluated?: BoundaryLogEntry["evaluated"];
  evaluatedDelta?: Delta;
};

export interface StoredEngineHistory {
  from: EngineHistory["from"];
  base: EngineState;
  log: StoredLogEntry[];
}

const STATE_DEPTH = 2;

const isDict = (value: unknown): value is Dict => typeof value === "object" && value !== null && !Array.isArray(value);

export const sameValue = (left: unknown, right: unknown): boolean => {
  if (left === right) return true;
  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null || Array.isArray(left) !== Array.isArray(right)) return false;
  const a = left as Dict;
  const b = right as Dict;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && sameValue(a[key], b[key]));
};

export function diffOf(left: object, right: object, depth: number): Delta {
  const base = left as Dict;
  const next = right as Dict;
  const delta: Delta = {};
  Object.keys(next).forEach((key) => {
    const was = base[key];
    const now = next[key];
    if (Object.hasOwn(base, key) && sameValue(was, now)) return;
    if (depth > 0 && Object.hasOwn(base, key) && isDict(was) && isDict(now)) (delta.n ??= {})[key] = diffOf(was, now, depth - 1);
    else (delta.r ??= {})[key] = now;
  });
  const gone = Object.keys(base).filter((key) => !Object.hasOwn(next, key));
  if (gone.length) delta.d = gone;
  return delta;
}

export function applyDelta<T extends object>(source: T, delta: Delta): T {
  const base = source as Dict;
  const out: Dict = {};
  const gone = new Set(delta.d ?? []);
  Object.keys(base).forEach((key) => {
    if (gone.has(key)) return;
    const nested = delta.n?.[key];
    out[key] = nested && isDict(base[key]) ? applyDelta(base[key] as Dict, nested) : delta.r && Object.hasOwn(delta.r, key) ? delta.r[key] : base[key];
  });
  Object.entries(delta.r ?? {}).forEach(([key, value]) => { if (!Object.hasOwn(out, key)) out[key] = value; });
  return out as T;
}

const exactly = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

const packCache = new WeakMap<object, { previous: object; before: object; afterDelta: Delta | null; evaluated: unknown; evaluatedDelta: Delta | null }>();

const packedParts = (entry: BoundaryLogEntry, previous: EngineState) => {
  const cached = packCache.get(entry.after);
  if (cached && cached.previous === previous && cached.before === entry.before && cached.evaluated === entry.evaluated) return cached;
  const afterDelta = diffOf(previous, entry.after, STATE_DEPTH);
  const evaluatedBase = previous.blackboard.values as Dict;
  const evaluatedDelta = entry.evaluated ? diffOf(evaluatedBase, entry.evaluated, 0) : null;
  const parts = {
    previous, before: entry.before, evaluated: entry.evaluated,
    afterDelta: exactly(applyDelta(previous, afterDelta), entry.after) ? afterDelta : null,
    evaluatedDelta: evaluatedDelta && entry.evaluated && exactly(applyDelta(evaluatedBase, evaluatedDelta), entry.evaluated) ? evaluatedDelta : null,
  };
  packCache.set(entry.after, parts);
  return parts;
};

export function packHistory(history: EngineHistory): StoredEngineHistory {
  let previous = history.base;
  const log = history.log.map((entry): StoredLogEntry => {
    const { before, after, evaluated, ...rest } = entry;
    const chained = sameValue(before, previous);
    const from = chained ? previous : before;
    const parts = packedParts(entry, from);
    previous = after;
    return {
      ...rest,
      ...(chained ? {} : { before }),
      ...(parts.afterDelta ? { afterDelta: parts.afterDelta } : { after }),
      ...(evaluated === null ? { evaluated: null } : parts.evaluatedDelta ? { evaluatedDelta: parts.evaluatedDelta } : { evaluated }),
    };
  });
  return { from: history.from, base: history.base, log };
}

export function unpackHistory(history: StoredEngineHistory): EngineHistory {
  let previous = history.base;
  const log = history.log.map((stored): BoundaryLogEntry => {
    const { before: storedBefore, after: storedAfter, afterDelta, evaluated: storedEvaluated, evaluatedDelta, ...rest } = stored;
    const before = storedBefore ?? previous;
    const after = storedAfter ?? applyDelta(before, afterDelta ?? {});
    const evaluated = evaluatedDelta ? applyDelta(before.blackboard.values as Dict, evaluatedDelta) as BoundaryLogEntry["evaluated"] : storedEvaluated ?? null;
    previous = after;
    return { ...rest, before, after, evaluated };
  });
  return { from: history.from, base: history.base, log };
}
