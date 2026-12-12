import { CLOCK_PART_KEY, CLOCK_READ_KEY, CLOCK_STORY_TIME_KEY, clockStart, timeReachedKey, type NormalizedStory, type PrimitiveValue, type TimedEffects } from "../schema";
import type { BoundaryLogEntry, EntryView } from "../engine";
import { applyTimeEffect, currentTime, timeChangeText, timeLabel, timeSpanLabel, timeWrites } from "./clock";

type Write = { q: string; v: PrimitiveValue };
type Values = Readonly<Record<string, PrimitiveValue>>;

export type ClockWriter = "read" | "checkpoint" | "transition" | "author";

export interface ClockMove {
  boundary: number;
  messageId: number;
  from: number;
  to: number;
  writer: ClockWriter;
}

export interface StoryTimeRow {
  time: number;
  label: string;
  move: ClockMove | null;
}

const writerOf = (story: NormalizedStory, entry: BoundaryLogEntry): ClockWriter => {
  if (entry.fired?.effects?.time) return "transition";
  const checkpoint = entry.after.activeCheckpointId !== entry.before.activeCheckpointId ? story.checkpointById[entry.after.activeCheckpointId] : undefined;
  if ((checkpoint?.effects as TimedEffects | undefined)?.time) return "checkpoint";
  const reads = entry.queue.applied.some((applied) => applied.source === "extractor" && applied.deltas.some((delta) => delta.q === CLOCK_READ_KEY));
  const authored = entry.queue.applied.some((applied) => applied.deltas.some((delta) => delta.writer === "manual"));
  return reads && !authored ? "read" : "author";
};

export const clockMoves = (story: NormalizedStory, log: readonly BoundaryLogEntry[]): ClockMove[] => {
  const clock = story.life?.clock;
  if (!clock) return [];
  return log.flatMap((entry) => {
    const before = entry.before.blackboard.values[CLOCK_STORY_TIME_KEY];
    const after = entry.after.blackboard.values[CLOCK_STORY_TIME_KEY];
    const from = typeof before === "number" ? before : clockStart(clock);
    if (typeof after !== "number" || after === from) return [];
    return [{ boundary: entry.boundary, messageId: entry.context.lastMessageId, from, to: after, writer: writerOf(story, entry) }];
  });
};

export const storyTimeRow = (story: NormalizedStory, values: Values, log: readonly BoundaryLogEntry[]): StoryTimeRow | null => {
  const clock = story.life?.clock;
  if (!clock) return null;
  const time = currentTime(clock, values);
  return { time, label: timeLabel(clock, story.life?.calendar, time), move: clockMoves(story, log).at(-1) ?? null };
};

export interface TimeChip {
  id: string;
  messageId: number;
  category: "progress";
  level: 1;
  state: "applied";
  text: string;
}

const playerTimeWidget = (widget: NonNullable<NormalizedStory["widgets"]>[number]): boolean => widget.audience === "player"
  && ((widget.kind === "scene" && widget.options?.time === true) || (widget.kind === "clock" && Boolean(widget.bind && "quality" in widget.bind && widget.bind.quality === CLOCK_PART_KEY)));

export const storyShowsTime = (story: Pick<NormalizedStory, "life" | "widgets">): boolean =>
  Boolean(story.life?.clock && (story.life.clock.display || (story.widgets ?? []).some(playerTimeWidget)));

export const timeChips = (story: NormalizedStory | null, log: readonly BoundaryLogEntry[]): TimeChip[] => {
  const clock = story?.life?.clock;
  if (!story || !clock || !storyShowsTime(story)) return [];
  return clockMoves(story, log).filter((move) => move.to > move.from).map((move) => ({
    id: `progress:time:${move.boundary}`, messageId: move.messageId, category: "progress", level: 1, state: "applied",
    text: timeChangeText(clock, story.life?.calendar, move.from, move.to),
  }));
};

export const spanLabel = (story: Pick<NormalizedStory, "life">, span: { from: number; to: number } | undefined): string | null => {
  const clock = story.life?.clock;
  return clock && span ? timeSpanLabel(clock, story.life?.calendar, span.from, span.to) : null;
};

export const reachedLabel = (story: NormalizedStory, values: Values, checkpoint: string): string | null => {
  const clock = story.life?.clock;
  const time = values[timeReachedKey(checkpoint)];
  return clock && typeof time === "number" ? timeLabel(clock, story.life?.calendar, time) : null;
};

export const timeEntry = (story: NormalizedStory, view: EntryView): Write[] => {
  const clock = story.life?.clock;
  if (!clock) return [];
  const effects = [view.fired?.effects?.time, (story.checkpointById[view.activeCheckpointId]?.effects as TimedEffects | undefined)?.time];
  const before = currentTime(clock, view.values);
  const time = effects.reduce<number>((at, effect) => (effect ? applyTimeEffect(clock, at, effect) : at), before);
  const reached = timeReachedKey(view.activeCheckpointId);
  return [
    ...timeWrites(clock, story.life?.calendar, view.values, time, time > before ? view.lastMessageId : undefined),
    ...(story.qualityByKey[reached] && view.values[reached] === undefined ? [{ q: reached, v: time }] : []),
  ];
};
