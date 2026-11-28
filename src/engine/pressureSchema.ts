import type { GateNode } from "./schema";
import type { QuestRewardEffects, RewardWrite } from "./gameSchema";

export const PRESSURE_KEY_PREFIX = "pressure_";
export const SITUATION_STAKES_MAX = 400;
export const SITUATION_WANTS_MAX = 240;
export const SITUATION_STAKEHOLDERS_MAX = 6;
export const SITUATION_DISCOVERIES_MAX = 12;
export const PRESSURES_PER_QUEST_MAX = 4;
export const PRESSURE_RULES_MAX = 6;
export const PRESSURE_THRESHOLDS_MAX = 6;
export const PRESSURE_MAX_LIMIT = 12;
export const PRESSURE_LABEL_MAX = 60;
export const PRESSURE_PERIOD_MAX = 99;
export const PRESSURE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/;

export interface QuestStakeholder {
  who: string;
  wants: string;
}

export interface PressureGateRule {
  when: GateNode;
}

export interface PressureTimeRule {
  every: { parts: number } | { days: number };
}

export type PressureRule = PressureGateRule | PressureTimeRule;

export interface PressureThreshold {
  value: number;
  label?: string;
  set?: Record<string, RewardWrite>;
  effects?: QuestRewardEffects;
}

export interface QuestPressure {
  id: string;
  label?: string;
  max: number;
  advance: PressureRule[];
  recede?: PressureRule[];
  at: PressureThreshold[];
  visible_when?: GateNode;
}

export const isTimeRule = (rule: PressureRule): rule is PressureTimeRule => "every" in rule;

export const pressureKey = (quest: string, pressure: string): string => `${PRESSURE_KEY_PREFIX}${quest}_${pressure}`;
export const pressureWasKey = (quest: string, pressure: string, rule: number): string => `${pressureKey(quest, pressure)}_was_${rule}`;
export const pressureTimeKey = (quest: string, pressure: string, rule: number): string => `${pressureKey(quest, pressure)}_t_${rule}`;
export const pressureAtKey = (quest: string, pressure: string, value: number): string => `${pressureKey(quest, pressure)}_at_${value}`;

export const isPressureKey = (key: string): boolean => key.startsWith(PRESSURE_KEY_PREFIX);

export const pressureRules = (pressure: Pick<QuestPressure, "advance" | "recede">): Array<{ rule: PressureRule; sign: 1 | -1; index: number }> =>
  [...pressure.advance.map((rule) => ({ rule, sign: 1 as const })), ...(pressure.recede ?? []).map((rule) => ({ rule, sign: -1 as const }))]
    .map((entry, index) => ({ ...entry, index }));

export const discoveryRef = (value: string): { page: "people" | "places"; entry: string; fact: string } | null => {
  const match = /^(people|places):([a-z0-9][a-z0-9-]{0,47})\.([a-z0-9][a-z0-9-]{0,47})$/.exec(value);
  return match ? { page: match[1] as "people" | "places", entry: match[2], fact: match[3] } : null;
};
