import {
  PRESSURE_ID_PATTERN, PRESSURE_LABEL_MAX, PRESSURE_MAX_LIMIT, PRESSURE_PERIOD_MAX, PRESSURE_RULES_MAX, PRESSURE_THRESHOLDS_MAX, PRESSURES_PER_QUEST_MAX,
  SITUATION_DISCOVERIES_MAX, SITUATION_STAKEHOLDERS_MAX, SITUATION_STAKES_MAX, SITUATION_WANTS_MAX, discoveryRef,
  type PressureRule, type PressureThreshold, type Quest, type QuestPressure, type QuestStakeholder, type ValidationError,
} from "../schema";
import { isRecord } from "@utils/guards";
import { addError, asString, refuse, rejectUnknownKeys } from "./common";
import { readGate } from "./gates";
import { readPayout } from "./payout";

export const SITUATION_KEYS = ["stakes", "stakeholders", "discoveries", "pressures"] as const;
const STAKEHOLDER_KEYS = ["who", "wants"] as const;
const PRESSURE_KEYS = ["id", "label", "max", "advance", "recede", "at", "visible_when"] as const;
const THRESHOLD_KEYS = ["value", "label", "set", "effects"] as const;
const THRESHOLD_LABEL_MAX = 160;

const isInt = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);

const text = (value: unknown, max: number, path: string, what: string, errors: ValidationError[]): string | null => {
  const read = asString(value)?.trim();
  return read && read.length <= max ? read : refuse(errors, path, `${what} is text of at most ${max} characters`, null);
};

const list = <T,>(value: unknown, path: string, max: number, read: (entry: unknown, at: string) => T | null, errors: ValidationError[]): T[] | undefined => {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > max) return refuse(errors, path, `${path} is a list of at most ${max}`, undefined);
  const items = value.map((entry, index) => read(entry, `${path}.${index}`)).filter((item): item is T => item !== null);
  return items.length ? items : undefined;
};

const readStakeholder = (value: unknown, path: string, errors: ValidationError[]): QuestStakeholder | null => {
  if (!isRecord(value)) return refuse(errors, path, "a stakeholder is {who, wants}", null);
  rejectUnknownKeys(value, STAKEHOLDER_KEYS, path, errors);
  const who = asString(value.who)?.trim() || refuse(errors, `${path}.who`, "who is a roster id or a faction id", null);
  const wants = text(value.wants, SITUATION_WANTS_MAX, `${path}.wants`, "wants", errors);
  return who && wants ? { who, wants } : null;
};

const readDiscovery = (value: unknown, path: string, errors: ValidationError[]): string | null => {
  const ref = asString(value)?.trim() ?? "";
  return discoveryRef(ref) ? ref : refuse(errors, path, "a discovery names a codex fact: people:<entry>.<fact> or places:<entry>.<fact>", null);
};

const readEvery = (value: unknown, path: string, errors: ValidationError[]): PressureRule | null => {
  const keys = isRecord(value) ? Object.keys(value) : [];
  const unit = keys.length === 1 && (keys[0] === "parts" || keys[0] === "days") ? keys[0] : null;
  const count = unit && isRecord(value) ? value[unit] : null;
  if (!unit || !isInt(count) || count < 1 || count > PRESSURE_PERIOD_MAX) {
    return refuse(errors, path, `every is {parts: n} or {days: n}, a whole number from 1 to ${PRESSURE_PERIOD_MAX}`, null);
  }
  return { every: unit === "parts" ? { parts: count } : { days: count } };
};

const readRule = (value: unknown, path: string, errors: ValidationError[]): PressureRule | null => {
  const keys = isRecord(value) ? Object.keys(value) : [];
  if (!isRecord(value) || keys.length !== 1 || (keys[0] !== "when" && keys[0] !== "every")) {
    return refuse(errors, path, "a pressure rule is {when: gate} (counts each time the gate becomes true) or {every: {parts|days}} (story time)", null);
  }
  if (keys[0] === "every") return readEvery(value.every, `${path}.every`, errors);
  const when = readGate(value.when, `${path}.when`, errors);
  return when ? { when } : null;
};

const readThreshold = (value: unknown, path: string, max: number, errors: ValidationError[]): PressureThreshold | null => {
  if (!isRecord(value)) return refuse(errors, path, "a threshold is {value, label?, set?, effects?}", null);
  rejectUnknownKeys(value, THRESHOLD_KEYS, path, errors);
  const at = isInt(value.value) && value.value >= 1 && value.value <= max ? value.value : refuse(errors, `${path}.value`, `value is a whole number from 1 to max (${max})`, null);
  const label = value.label === undefined ? undefined : text(value.label, THRESHOLD_LABEL_MAX, `${path}.label`, "label", errors) ?? undefined;
  const payout = readPayout({ ...value, label: undefined, visible_when: undefined }, path, errors);
  return at === null ? null : { value: at, ...(label ? { label } : {}), ...(payout.set ? { set: payout.set } : {}), ...(payout.effects ? { effects: payout.effects } : {}) };
};

const readPressure = (value: unknown, path: string, errors: ValidationError[]): QuestPressure | null => {
  if (!isRecord(value)) return refuse(errors, path, "a pressure is {id, max, advance, at, label?, recede?, visible_when?}", null);
  rejectUnknownKeys(value, PRESSURE_KEYS, path, errors);
  const id = asString(value.id)?.trim() ?? "";
  if (!PRESSURE_ID_PATTERN.test(id)) addError(errors, `${path}.id`, "a pressure id is a lowercase slug without underscores");
  const label = value.label === undefined ? undefined : text(value.label, PRESSURE_LABEL_MAX, `${path}.label`, "label", errors) ?? undefined;
  const max = isInt(value.max) && value.max >= 1 && value.max <= PRESSURE_MAX_LIMIT ? value.max : refuse(errors, `${path}.max`, `max is a whole number from 1 to ${PRESSURE_MAX_LIMIT}`, null);
  const rule = (entry: unknown, at: string) => readRule(entry, at, errors);
  const advance = value.advance === undefined ? refuse(errors, `${path}.advance`, "a pressure needs advance: the events or story time that make it worse", undefined)
    : list(value.advance, `${path}.advance`, PRESSURE_RULES_MAX, rule, errors);
  const recede = list(value.recede, `${path}.recede`, PRESSURE_RULES_MAX, rule, errors);
  const at = value.at === undefined ? refuse(errors, `${path}.at`, "a pressure needs at: the thresholds where the world moves on", undefined)
    : list(value.at, `${path}.at`, PRESSURE_THRESHOLDS_MAX, (entry, where) => readThreshold(entry, where, max ?? PRESSURE_MAX_LIMIT, errors), errors);
  const visible = value.visible_when === undefined ? null : readGate(value.visible_when, `${path}.visible_when`, errors);
  if (!PRESSURE_ID_PATTERN.test(id) || max === null || !advance || !at) return null;
  return { id, ...(label ? { label } : {}), max, advance, ...(recede ? { recede } : {}), at, ...(visible ? { visible_when: visible } : {}) };
};

export const readSituation = (value: Record<string, unknown>, path: string, errors: ValidationError[]): Pick<Quest, "stakes" | "stakeholders" | "discoveries" | "pressures"> => {
  const stakes = value.stakes === undefined ? null : text(value.stakes, SITUATION_STAKES_MAX, `${path}.stakes`, "stakes", errors);
  const stakeholders = list(value.stakeholders, `${path}.stakeholders`, SITUATION_STAKEHOLDERS_MAX, (entry, at) => readStakeholder(entry, at, errors), errors);
  const discoveries = list(value.discoveries, `${path}.discoveries`, SITUATION_DISCOVERIES_MAX, (entry, at) => readDiscovery(entry, at, errors), errors);
  const pressures = list(value.pressures, `${path}.pressures`, PRESSURES_PER_QUEST_MAX, (entry, at) => readPressure(entry, at, errors), errors);
  return {
    ...(stakes ? { stakes } : {}), ...(stakeholders ? { stakeholders } : {}), ...(discoveries ? { discoveries } : {}), ...(pressures ? { pressures } : {}),
  };
};
