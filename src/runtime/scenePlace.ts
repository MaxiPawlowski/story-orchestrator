import { PARTY_LOCATION_KEY, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { placeName } from "./historyNotes";
import type { ParsedDelta } from "@extraction/index";
import type { SceneBreakSignal } from "@memory/index";

export const SCENE_BREAK_RECENT = 6;
export const PLACE_ROWS = 20;
export const JUST_LEFT_WITHIN = 24;
export const UNLISTED_PREFIX = "other:";
export const PLACE_HELD = "location held: one read, waiting for a second read or a scene break";

export type PlaceChange = "first" | "agree" | "break";

export interface PlaceRow {
  at: number;
  value: string;
  label?: string;
  by: PlaceChange;
}

export interface PlaceTrack {
  rows: PlaceRow[];
  pending?: { at: number; value: string; label?: string };
}

export interface PlaceNow {
  value: string;
  label?: string;
  at: number | null;
  left: { value: string; label?: string; at: number } | null;
}

type Values = Readonly<Record<string, PrimitiveValue>>;

export const unlistedKey = (label: string): string => `${UNLISTED_PREFIX}${label.trim().toLowerCase().replace(/\s+/g, " ")}`;

export const isUnlisted = (value: string): boolean => value.startsWith(UNLISTED_PREFIX);

export const BACKLOG_READ = "memorize:";

export function sceneBreakRefusal(signal: SceneBreakSignal, sceneStart: number, newest: number, history = false): string | null {
  if (!Number.isInteger(signal.at) || signal.at > newest) return "scene break after the newest message";
  if (signal.at <= sceneStart) return "scene break inside the last summarized scene";
  if (!history && newest - signal.at >= SCENE_BREAK_RECENT) return "scene break older than the newest messages";
  return null;
}

export const summaryRange = (sceneStart: number, signal: SceneBreakSignal): { from: number; to: number } | null =>
  signal.at - 1 >= sceneStart ? { from: sceneStart, to: signal.at - 1 } : null;

const lastRow = (track: PlaceTrack | undefined): PlaceRow | null => track?.rows.at(-1) ?? null;

export function placeNow(track: PlaceTrack | undefined, values: Values): PlaceNow | null {
  const board = values[PARTY_LOCATION_KEY];
  const last = lastRow(track);
  const rows = track?.rows ?? [];
  const boardValue = typeof board === "string" && board.trim() ? board : null;
  const current = last && (isUnlisted(last.value) || last.value === boardValue) ? last : null;
  if (current) {
    const before = rows.at(-2) ?? null;
    return { value: current.value, ...(current.label ? { label: current.label } : {}), at: current.at,
      left: before && before.value !== current.value ? { value: before.value, ...(before.label ? { label: before.label } : {}), at: current.at } : null };
  }
  if (!boardValue) return null;
  return { value: boardValue, at: null, left: last && last.value !== boardValue ? { value: last.value, ...(last.label ? { label: last.label } : {}), at: last.at } : null };
}

interface Candidate {
  value: string;
  label?: string;
  delta?: ParsedDelta;
}

export interface SteadyInput {
  track: PlaceTrack | undefined;
  values: Values;
  deltas: readonly ParsedDelta[];
  unlisted?: string | null;
  at: number;
  breakAt: number | null;
}

export interface SteadyResult {
  deltas: ParsedDelta[];
  held: ParsedDelta[];
  track: PlaceTrack;
  changed: PlaceRow | null;
  since?: number;
}

const candidateOf = (input: SteadyInput): Candidate | null => {
  const listed = [...input.deltas].reverse().find((entry) => entry.delta.q === PARTY_LOCATION_KEY && typeof entry.delta.v === "string");
  if (listed) return { value: listed.delta.v as string, delta: listed };
  const label = input.unlisted?.trim();
  return label ? { value: unlistedKey(label), label } : null;
};

export function steadyPlace(input: SteadyInput): SteadyResult {
  const track: PlaceTrack = { rows: [...(input.track?.rows ?? [])], ...(input.track?.pending ? { pending: input.track.pending } : {}) };
  const others = input.deltas.filter((entry) => entry.delta.q !== PARTY_LOCATION_KEY);
  const candidate = candidateOf(input);
  if (!candidate) return { deltas: [...input.deltas], held: [], track, changed: null };
  const now = placeNow(track, input.values);
  const pass = candidate.delta ? [...others, candidate.delta] : others;
  if (now && now.value === candidate.value) {
    delete track.pending;
    return { deltas: pass, held: [], track, changed: null };
  }
  const by: PlaceChange | null = !now ? "first" : input.breakAt !== null ? "break" : track.pending?.value === candidate.value ? "agree" : null;
  if (!by) {
    track.pending = { at: input.at, value: candidate.value, ...(candidate.label ? { label: candidate.label } : {}) };
    return { deltas: others, held: candidate.delta ? [candidate.delta] : [], track, changed: null };
  }
  const changed: PlaceRow = { at: input.breakAt ?? input.at, value: candidate.value, ...(candidate.label ? { label: candidate.label } : {}), by };
  const since = by === "agree" ? track.pending?.at : undefined;
  delete track.pending;
  track.rows = [...track.rows, changed].slice(-PLACE_ROWS);
  return { deltas: pass, held: [], track, changed, ...(since !== undefined ? { since } : {}) };
}

export const placeSceneBreak = (steady: { changed?: PlaceRow | null; since?: number }, sceneStart: number): SceneBreakSignal | null =>
  steady.changed?.by === "agree" && steady.since !== undefined && steady.since > sceneStart ? { at: steady.since, reason: "location" } : null;

export const placeBreakOf = (memory: { placeBreaks: boolean; sceneStart: (to: number) => number }, steady: { changed?: PlaceRow | null; since?: number },
  newest: number): SceneBreakSignal | undefined => (memory.placeBreaks ? placeSceneBreak(steady, memory.sceneStart(newest)) ?? undefined : undefined);

export const movedAt = (track: PlaceTrack | undefined): number | null => [...(track?.rows ?? [])].reverse().find((row) => row.by !== "first")?.at ?? null;

export function rollbackPlaces(track: PlaceTrack | undefined, messageId: number): PlaceTrack | undefined {
  if (!track) return track;
  const rows = track.rows.filter((row) => row.at < messageId);
  return { rows, ...(track.pending && track.pending.at < messageId ? { pending: track.pending } : {}) };
}

export const sanitizePlaces = (value: unknown): PlaceTrack | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as { rows?: unknown; pending?: unknown };
  const rowOk = (row: unknown): row is PlaceRow => Boolean(row) && typeof row === "object" && typeof (row as PlaceRow).at === "number" && typeof (row as PlaceRow).value === "string";
  const rows = Array.isArray(raw.rows) ? raw.rows.filter(rowOk).slice(-PLACE_ROWS) : [];
  const pending = raw.pending && typeof raw.pending === "object" && typeof (raw.pending as PlaceRow).at === "number" && typeof (raw.pending as PlaceRow).value === "string"
    ? raw.pending as PlaceTrack["pending"] : undefined;
  return { rows, ...(pending ? { pending } : {}) };
};

export type PlaceName = (value: string) => string | null;

export const placeNamer = (story: NormalizedStory, values: Values, resting: (text: string) => string): PlaceName =>
  (value) => placeName(story, { ...values, [PARTY_LOCATION_KEY]: value }, resting);

export const unlistedAt = (track: PlaceTrack | undefined, messageId: number): boolean => {
  const row = [...(track?.rows ?? [])].reverse().find((entry) => entry.at <= messageId);
  return Boolean(row && isUnlisted(row.value));
};

export function scenePlaceLine(story: NormalizedStory | null, track: PlaceTrack | undefined, values: Values, resting: (text: string) => string, newest: number): string | null {
  return story ? currentPlaceLine(placeNow(track, values), placeNamer(story, values, resting), newest) : null;
}

export function checkpointAwayLine(story: NormalizedStory | null, checkpointId: string | null, track: PlaceTrack | undefined, values: Values,
  resting: (text: string) => string): string | null {
  const away = story ? checkpointAway(story, checkpointId, placeNow(track, values), placeNamer(story, values, resting)) : null;
  return away ? awayLine(away) : null;
}

export function currentPlaceLine(now: PlaceNow | null, name: PlaceName, newest: number): string | null {
  if (!now) return null;
  const here = isUnlisted(now.value) ? now.label ?? null : name(now.value);
  if (!here) return null;
  const left = now.left && newest - now.left.at <= JUST_LEFT_WITHIN ? (isUnlisted(now.left.value) ? now.left.label ?? null : name(now.left.value)) : null;
  return left && left !== here ? `Where the scene is now: ${here}; the party has just left ${left}.` : `Where the scene is now: ${here}.`;
}

export interface CheckpointPlace {
  written: string;
  now: string;
}

export function checkpointAway(story: NormalizedStory, checkpointId: string | null, now: PlaceNow | null, name: PlaceName): CheckpointPlace | null {
  const checkpoint = checkpointId ? story.checkpointById[checkpointId] : null;
  const home = checkpoint?.state_snapshot?.[PARTY_LOCATION_KEY];
  if (!now || typeof home !== "string" || !home || home === now.value) return null;
  const written = name(home);
  const here = isUnlisted(now.value) ? now.label ?? null : name(now.value);
  return written && here ? { written, now: here } : null;
}

export const awayLine = (away: CheckpointPlace): string =>
  `Background only: this direction was written for ${away.written}, and the scene is now at ${away.now}. `
  + `Treat it as what waits there, not as what is happening now; do not move the scene back or describe ${away.written} as present.`;

export function nearPlaces(story: NormalizedStory, checkpointId: string, reachable: readonly string[], now: PlaceNow | null): string[] {
  const near = new Set<string>();
  const add = (value: unknown) => { if (typeof value === "string" && value && !isUnlisted(value)) near.add(value); };
  const visit = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const leaf = node as { q?: unknown; v?: unknown; all?: unknown; any?: unknown; not?: unknown };
    if (leaf.q === PARTY_LOCATION_KEY) (Array.isArray(leaf.v) ? leaf.v : [leaf.v]).forEach(add);
    [leaf.all, leaf.any].forEach((list) => { if (Array.isArray(list)) list.forEach(visit); });
    visit(leaf.not);
  };
  for (const id of [checkpointId, ...reachable]) {
    add(story.checkpointById[id]?.state_snapshot?.[PARTY_LOCATION_KEY]);
    (story.outgoingByCheckpoint[id] ?? []).forEach((transition) => visit(transition.gate));
  }
  if (now) { add(now.value); if (now.left) add(now.left.value); }
  return [...near];
}
