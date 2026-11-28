import { LAPSED_RESOLUTION, questClosedKey, type BoundaryLogEntry, type NormalizedStory } from "@engine/index";
import type { PlayerTurn, PressureCrossing } from "@pacing/engagement";
import type { PromisesState } from "@memory/promises/types";
import type { MemoryRuntimeState } from "./types";
import { playerTurnIds } from "./agencyRecovery";
import { gameLayer } from "@engine/validate/gameLayer";

export interface EngagementSignals {
  memoryIds: number[];
  relationEvents: number[];
  resolutions?: number[];
  pressures?: PressureCrossing[];
}

export interface EngagementSources {
  memory: Pick<MemoryRuntimeState, "entries" | "ledger">;
  promises?: PromisesState | null;
  story?: Pick<NormalizedStory, "quests"> | null;
  log?: readonly Pick<BoundaryLogEntry, "context" | "before" | "after">[];
  pressuresOn?: boolean;
  scrub?: (text: string) => string;
}

const ids = (rows: ReadonlyArray<{ messageId?: number }>): number[] =>
  rows.flatMap((row) => (typeof row.messageId === "number" && Number.isFinite(row.messageId) ? [row.messageId] : []));

const closedAt = (value: unknown): boolean => typeof value === "string" && value !== "" && value !== LAPSED_RESOLUTION;

export const questResolutionMessages = (story: Pick<NormalizedStory, "quests"> | null | undefined, log: EngagementSources["log"] = []): number[] => {
  const keys = (story?.quests ?? []).map((quest) => questClosedKey(quest.id));
  if (!keys.length) return [];
  return log.flatMap((entry) => (keys.some((key) => entry.before.blackboard.values[key] !== entry.after.blackboard.values[key] && closedAt(entry.after.blackboard.values[key]))
    ? [entry.context.lastMessageId] : []));
};

const kept = (scrub: ((text: string) => string) | undefined, text: string): boolean => !scrub || scrub(text).trim() === text.trim();

export const pressureCrossingsFrom = (sources: Pick<EngagementSources, "story" | "log" | "pressuresOn" | "scrub">): PressureCrossing[] => {
  if (sources.pressuresOn === false || !sources.story?.quests?.some((quest) => quest.pressures?.length)) return [];
  return (gameLayer()?.situations.pressureCrossings(sources.story, sources.log ?? []) ?? []).flatMap((row) => {
    if (!kept(sources.scrub, row.label)) return [];
    return [row.cue && !kept(sources.scrub, row.cue) ? { label: row.label, messageId: row.messageId } : row];
  });
};

export const engagementSignalsFrom = (sources: EngagementSources): EngagementSignals => ({
  memoryIds: [...ids(sources.memory.entries), ...ids(sources.memory.ledger ?? [])],
  relationEvents: (sources.promises?.rows ?? []).flatMap((row) => [row.source.messageId, ...row.events.map((event) => event.source.messageId)]),
  resolutions: questResolutionMessages(sources.story, sources.log),
  pressures: pressureCrossingsFrom(sources),
});

const textOf = (row: unknown): string => {
  const mes = (row as { mes?: unknown } | null)?.mes;
  return typeof mes === "string" ? mes : "";
};

export const playerTurnsOf = (rows: readonly unknown[]): PlayerTurn[] => playerTurnIds(rows).map((id) => ({ id, text: textOf(rows[id]) }));
