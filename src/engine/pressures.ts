import { evaluateGate, type GateReader } from "./gates";
import {
  isTimeRule, pressureAtKey, pressureKey, pressureRules, pressureTimeKey, pressureWasKey, questClosedKey,
  type NormalizedStory, type PrimitiveValue, type Quality, type Quest, type QuestPressure, type PressureThreshold, type RewardWrite, type StoryClock,
} from "./schema";
import { currentTime } from "./life/clock";

type Values = Readonly<Record<string, unknown>>;
type Write = { q: string; v: PrimitiveValue };
type PressureStory = Pick<NormalizedStory, "quests" | "qualityByKey" | "life">;

export const PRESSURE_NEAR_SHARE = 0.5;

export interface PressureLatchView {
  boundary: number;
  values: Readonly<Record<string, PrimitiveValue>>;
  phase?: "first" | "after-entry";
  pressures?: boolean;
}

export interface QuestPressureRef {
  quest: Quest;
  pressure: QuestPressure;
}

export interface ReachedThreshold extends QuestPressureRef {
  threshold: PressureThreshold;
  key: string;
  boundary: number;
}

const compare = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

const reader = (values: Values): GateReader => ({ get: (key) => values[key] as PrimitiveValue | undefined });

const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

export const questOpen = (quest: Pick<Quest, "id">, values: Values): boolean => {
  const closed = values[questClosedKey(quest.id)];
  return !(typeof closed === "string" && closed);
};

export const questPressures = (story: Pick<NormalizedStory, "quests"> | null | undefined): QuestPressureRef[] =>
  [...(story?.quests ?? [])].sort((left, right) => compare(left.id, right.id))
    .flatMap((quest) => [...(quest.pressures ?? [])].sort((left, right) => compare(left.id, right.id)).map((pressure) => ({ quest, pressure })));

export const hasPressures = (story: Pick<NormalizedStory, "quests"> | null | undefined): boolean => Boolean(story?.quests?.some((quest) => quest.pressures?.length));

export const pressureValue = (quest: Pick<Quest, "id">, pressure: Pick<QuestPressure, "id">, values: Values): number => num(values[pressureKey(quest.id, pressure.id)]);

const periodOf = (rule: { every: { parts: number } | { days: number } }, clock: StoryClock): number =>
  ("parts" in rule.every ? rule.every.parts : rule.every.days * clock.times.length);

const stepPressure = (story: PressureStory, { quest, pressure }: QuestPressureRef, values: Values): { delta: number; writes: Write[] } => {
  const writes: Write[] = [];
  let delta = 0;
  const clock = story.life?.clock;
  for (const { rule, sign, index } of pressureRules(pressure)) {
    if (!isTimeRule(rule)) {
      const now = evaluateGate(rule.when, reader(values));
      const was = values[pressureWasKey(quest.id, pressure.id, index)] === true;
      if (now && !was) delta += sign;
      if (now !== was) writes.push({ q: pressureWasKey(quest.id, pressure.id, index), v: now });
      continue;
    }
    if (!clock) continue;
    const key = pressureTimeKey(quest.id, pressure.id, index);
    const time = currentTime(clock, values as Readonly<Record<string, PrimitiveValue>>);
    const last = values[key];
    if (typeof last !== "number" || time < last) {
      if (last !== time) writes.push({ q: key, v: time });
      continue;
    }
    const period = periodOf(rule, clock);
    const steps = Math.floor((time - last) / period);
    if (steps <= 0) continue;
    delta += sign * steps;
    writes.push({ q: key, v: last + steps * period });
  }
  return { delta, writes };
};

const withinStepRule = (quality: Quality | undefined, value: number): number => {
  const rule = quality?.type === "int" ? quality.step_rule : undefined;
  const ruled = rule ? Math.max(rule.min ?? value, Math.min(rule.max ?? value, value)) : value;
  return quality?.type === "int" ? Math.round(ruled) : ruled;
};

const thresholdSets = (story: PressureStory, reached: readonly ReachedThreshold[], values: Values): Write[] => {
  const slots = new Map<string, { literal?: PrimitiveValue; add: number }>();
  for (const item of reached) {
    for (const [key, write] of Object.entries(item.threshold.set ?? {}) as Array<[string, RewardWrite]>) {
      const slot = slots.get(key) ?? { add: 0 };
      if (typeof write === "object") slot.add += write.add;
      else if (slot.literal === undefined) slot.literal = write;
      slots.set(key, slot);
    }
  }
  return [...slots].sort(([left], [right]) => compare(left, right)).map(([key, slot]) => ({
    q: key, v: slot.literal !== undefined ? slot.literal : withinStepRule(story.qualityByKey[key], num(values[key]) + slot.add),
  }));
};

export const pressureLatches = (story: PressureStory, view: PressureLatchView): Write[] => {
  if (view.phase === "after-entry" || view.pressures === false || !hasPressures(story)) return [];
  const writes: Write[] = [];
  const reached: ReachedThreshold[] = [];
  for (const ref of questPressures(story)) {
    if (!questOpen(ref.quest, view.values)) continue;
    const { delta, writes: ruleWrites } = stepPressure(story, ref, view.values);
    writes.push(...ruleWrites);
    const key = pressureKey(ref.quest.id, ref.pressure.id);
    const current = num(view.values[key]);
    const next = Math.max(0, Math.min(ref.pressure.max, current + delta));
    if (next !== current) writes.push({ q: key, v: next });
    for (const threshold of [...ref.pressure.at].sort((left, right) => left.value - right.value)) {
      const atKey = pressureAtKey(ref.quest.id, ref.pressure.id, threshold.value);
      if (view.values[atKey] !== undefined || next < threshold.value) continue;
      writes.push({ q: atKey, v: view.boundary });
      reached.push({ ...ref, threshold, key: atKey, boundary: view.boundary });
    }
  }
  return [...writes, ...thresholdSets(story, reached, view.values)];
};

export const reachedThresholds = (story: Pick<NormalizedStory, "quests"> | null | undefined, values: Values): ReachedThreshold[] =>
  questPressures(story).flatMap((ref) => ref.pressure.at.flatMap((threshold) => {
    const key = pressureAtKey(ref.quest.id, ref.pressure.id, threshold.value);
    const boundary = values[key];
    return typeof boundary === "number" ? [{ ...ref, threshold, key, boundary }] : [];
  })).sort((left, right) => left.boundary - right.boundary || compare(left.key, right.key));

export const landedThresholds = (story: Pick<NormalizedStory, "quests"> | null | undefined, before: Values, after: Values): ReachedThreshold[] =>
  reachedThresholds(story, after).filter((item) => before[item.key] === undefined);

export const pressureWorldInfo = (story: Pick<NormalizedStory, "quests"> | null | undefined, values: Values): unknown[] =>
  reachedThresholds(story, values).flatMap((item) => (item.threshold.effects?.world_info === undefined ? [] : [item.threshold.effects.world_info]));

export const pressureName = ({ quest, pressure }: QuestPressureRef): string => pressure.label ?? quest.title;

export interface PressureCrossingRow {
  label: string;
  messageId: number;
  cue?: string;
}

export const pressureCrossings = (story: Pick<NormalizedStory, "quests"> | null | undefined,
  log: ReadonlyArray<{ context: { lastMessageId: number }; before: { blackboard: { values: Values } }; after: { blackboard: { values: Values } } }>): PressureCrossingRow[] =>
  (hasPressures(story) ? log.flatMap((entry) => landedThresholds(story, entry.before.blackboard.values, entry.after.blackboard.values).map((item) => ({
    label: pressureName(item), messageId: entry.context.lastMessageId, ...(item.threshold.label ? { cue: item.threshold.label } : {}),
  }))) : []);

export interface PressureNearness {
  id: string;
  label: string;
  value: number;
  next: number;
  cue?: string;
  urgency: number;
}

export const pressureNearness = (story: Pick<NormalizedStory, "quests"> | null | undefined, values: Values): PressureNearness[] => questPressures(story).flatMap((ref) => {
  if (!questOpen(ref.quest, values)) return [];
  const value = pressureValue(ref.quest, ref.pressure, values);
  const next = [...ref.pressure.at].sort((left, right) => left.value - right.value)
    .find((threshold) => values[pressureAtKey(ref.quest.id, ref.pressure.id, threshold.value)] === undefined && threshold.value > value);
  if (!next || value <= 0) return [];
  const urgency = value / next.value;
  return urgency >= PRESSURE_NEAR_SHARE ? [{
    id: `${ref.quest.id}:${ref.pressure.id}`, label: pressureName(ref), value, next: next.value, ...(next.label ? { cue: next.label } : {}), urgency,
  }] : [];
});

type SituationStory = Pick<NormalizedStory, "quests" | "roster" | "factions">;

const memberName = (story: Pick<NormalizedStory, "roster">, id: string): string => story.roster.find((member) => member.id === id)?.name ?? id;

const stakeholderName = (story: SituationStory, who: string): string =>
  story.factions?.find((faction) => faction.id === who)?.name ?? memberName(story, who);

const holds = (story: SituationStory, who: string, memberId: string): "self" | "group" | null => {
  if (who === memberId) return "self";
  return story.factions?.some((faction) => faction.id === who) && story.roster.find((member) => member.id === memberId)?.factions?.includes(who) ? "group" : null;
};

export const stakeholderLines = (story: SituationStory, values: Values, memberId: string): string[] => (story.quests ?? []).flatMap((quest) => {
  if (!quest.stakeholders?.length || !questOpen(quest, values)) return [];
  const own = quest.stakeholders.flatMap((holder) => {
    const tie = holds(story, holder.who, memberId);
    if (tie === "self") return [`- In "${quest.title}", you want: ${holder.wants}`];
    return tie === "group" ? [`- In "${quest.title}", your group, ${stakeholderName(story, holder.who)}, wants: ${holder.wants}`] : [];
  });
  return own.length && quest.stakes ? [...own, `- What is at stake in "${quest.title}": ${quest.stakes}`] : own;
});

export const situationDirectorLines = (story: SituationStory, values: Values): string[] => (story.quests ?? []).flatMap((quest) => {
  if ((!quest.stakes && !quest.stakeholders?.length) || !questOpen(quest, values)) return [];
  const wants = (quest.stakeholders ?? []).map((holder) => `${stakeholderName(story, holder.who)} wants ${holder.wants}`);
  return [`${quest.title}: ${[...(quest.stakes ? [`at stake, ${quest.stakes}`] : []), ...wants].join("; ")}`];
});

export interface PressureAuthorRow {
  quest: string;
  id: string;
  label: string;
  value: number;
  max: number;
  open: boolean;
  thresholds: Array<{ value: number; label?: string; boundary: number | null }>;
}

export const pressureAuthorRows = (story: Pick<NormalizedStory, "quests"> | null | undefined, values: Values): PressureAuthorRow[] => questPressures(story).map((ref) => ({
  quest: ref.quest.id, id: ref.pressure.id, label: pressureName(ref), value: pressureValue(ref.quest, ref.pressure, values), max: ref.pressure.max,
  open: questOpen(ref.quest, values),
  thresholds: ref.pressure.at.map((threshold) => {
    const boundary = values[pressureAtKey(ref.quest.id, ref.pressure.id, threshold.value)];
    return { value: threshold.value, ...(threshold.label ? { label: threshold.label } : {}), boundary: typeof boundary === "number" ? boundary : null };
  }),
}));

export const pressureVisible = (pressure: Pick<QuestPressure, "visible_when">, values: Values): boolean => !pressure.visible_when || evaluateGate(pressure.visible_when, reader(values));

export const pressureByKey = (story: Pick<NormalizedStory, "quests"> | null | undefined, key: string): QuestPressureRef | null =>
  questPressures(story).find((ref) => pressureKey(ref.quest.id, ref.pressure.id) === key) ?? null;
