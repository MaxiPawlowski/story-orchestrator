import {
  AGENDA_ASKS_PLAYER, AGENDA_ENDS_MAX, AGENDA_EVERY_DEFAULT, AGENDA_LIMIT_MAX, AGENDA_METHODS_MAX, AGENDA_NO_METHOD, AGENDA_PACES,
  agendaChapterKey, agendaEndKey, agendaLeftKey, agendaMethodKey, agendaRepeatsKey, agendaStepKey, agendaWaitKey, methodRepeatsKey, methodStepKey,
  type Agenda, type AgendaEnd, type AgendaMethod, type AgendaStep, type GateNode, type LifeMember, type PrimitiveValue, type Quality, type ValidationError,
} from "../schema";
import { isRecord } from "@utils/guards";
import { evaluateGate } from "../gates";
import { addError, asString, isOneOf, refuse, rejectUnknownKeys } from "./common";
import { readGate } from "./gates";
import { readCheckpointEffects } from "./checkpoints";
import { GAME_ID_PATTERN } from "./checks";

const AGENDA_KEYS = ["id", "goal", "steps", "pace", "every", "priority", "methods", "ends"] as const;
const STEP_KEYS = ["text", "when", "effect", "public", "repeat", "asks"] as const;
const STEP_EFFECT_KEYS = ["world_info", "npc_replies"] as const;
const METHOD_KEYS = ["id", "steps", "when", "abandon_when", "limit"] as const;
const END_KEYS = ["id", "when", "label"] as const;
const MACRO = /\{\{|\}\}/;
export const AGENDA_TEXT_MAX = 200;

export interface AgendaContext {
  member: string;
  roster: ReadonlySet<string>;
}

const isInt = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);

const isSlug = (id: string): boolean => GAME_ID_PATTERN.test(id) && !id.includes("_");

const readText = (value: unknown, path: string, errors: ValidationError[], max = AGENDA_TEXT_MAX): string | null => {
  const text = asString(value)?.trim();
  return text && text.length <= max ? text : refuse(errors, path, `text of at most ${max} characters is required`, null);
};

const readPlain = (value: unknown, path: string, errors: ValidationError[], max: number): string | null => {
  const text = readText(value, path, errors, max);
  return text && MACRO.test(text) ? refuse(errors, path, "plain text only: macros are not expanded", null) : text;
};

export const readStepEffect = (value: unknown, path: string, errors: ValidationError[]): AgendaStep["effect"] => {
  if (value === undefined) return undefined;
  if (!isRecord(value)) return refuse(errors, path, "effect is {world_info?, npc_replies?}", undefined);
  if (value.cast_changes !== undefined) addError(errors, `${path}.cast_changes`, "an agenda never changes the cast: that is a checkpoint effect");
  rejectUnknownKeys(Object.fromEntries(Object.entries(value).filter(([key]) => key !== "cast_changes")), STEP_EFFECT_KEYS, path, errors);
  const effects = readCheckpointEffects(value, path, errors);
  (effects?.npc_replies ?? []).forEach((reply, index) => {
    if (reply.trigger !== "onEnter") addError(errors, `${path}.npc_replies.${index}.trigger`, "an agenda step's reply fires once, when the step lands: trigger onEnter");
  });
  const kept = {
    ...(value.world_info !== undefined ? { world_info: value.world_info } : {}),
    ...(effects?.npc_replies?.length ? { npc_replies: effects.npc_replies } : {}),
  };
  return Object.keys(kept).length ? kept : undefined;
};

const readAsks = (value: unknown, path: string, ctx: AgendaContext, errors: ValidationError[]): string | undefined => {
  if (value === undefined) return undefined;
  const asks = asString(value)?.trim() ?? "";
  if (asks === AGENDA_ASKS_PLAYER || (ctx.roster.has(asks) && asks !== ctx.member)) return asks;
  return refuse(errors, path, `asks names another cast member's id or "${AGENDA_ASKS_PLAYER}"`, undefined);
};

const readStep = (value: unknown, path: string, ctx: AgendaContext, errors: ValidationError[]): AgendaStep | null => {
  if (!isRecord(value)) return refuse(errors, path, "a step is {text, when?, effect?}", null);
  rejectUnknownKeys(value, STEP_KEYS, path, errors);
  const text = readText(value.text, `${path}.text`, errors);
  const when = value.when === undefined ? null : readGate(value.when, `${path}.when`, errors);
  if (value.public !== undefined && typeof value.public !== "boolean") addError(errors, `${path}.public`, "public is true or false");
  if (value.repeat !== undefined && typeof value.repeat !== "boolean") addError(errors, `${path}.repeat`, "repeat is true or false");
  const effect = readStepEffect(value.effect, `${path}.effect`, errors);
  const asks = readAsks(value.asks, `${path}.asks`, ctx, errors);
  if (!text) return null;
  return {
    text, ...(when ? { when } : {}), ...(effect ? { effect } : {}), ...(value.public === true ? { public: true } : {}), ...(value.repeat === true ? { repeat: true } : {}),
    ...(asks ? { asks } : {}),
  };
};

const readSteps = (value: unknown, path: string, ctx: AgendaContext, errors: ValidationError[]): AgendaStep[] => {
  const steps = Array.isArray(value) && value.length
    ? value.map((entry, index) => readStep(entry, `${path}.${index}`, ctx, errors)).filter((step): step is AgendaStep => step !== null)
    : refuse(errors, path, "an agenda needs at least one step", []);
  steps.slice(0, -1).forEach((step, index) => { if (step.repeat) addError(errors, `${path}.${index}.repeat`, "only the last step repeats"); });
  return steps;
};

const readId = (value: unknown, path: string, what: string, errors: ValidationError[]): string => {
  const id = asString(value)?.trim() ?? "";
  if (!isSlug(id)) addError(errors, path, `${what} id is a lowercase slug without underscores`);
  return id;
};

const readMethod = (value: unknown, path: string, ctx: AgendaContext, errors: ValidationError[]): AgendaMethod | null => {
  if (!isRecord(value)) return refuse(errors, path, "a method is {id, steps, when?, abandon_when?, limit?}", null);
  rejectUnknownKeys(value, METHOD_KEYS, path, errors);
  const id = readId(value.id, `${path}.id`, "a method", errors);
  if (id === AGENDA_NO_METHOD) addError(errors, `${path}.id`, `"${AGENDA_NO_METHOD}" is kept for "no way open"`);
  const steps = readSteps(value.steps, `${path}.steps`, ctx, errors);
  const when = value.when === undefined ? null : readGate(value.when, `${path}.when`, errors);
  const abandon = value.abandon_when === undefined ? null : readGate(value.abandon_when, `${path}.abandon_when`, errors);
  const limit = value.limit === undefined ? null : readPlain(value.limit, `${path}.limit`, errors, AGENDA_LIMIT_MAX);
  if (!isSlug(id) || id === AGENDA_NO_METHOD || !steps.length) return null;
  return { id, steps, ...(when ? { when } : {}), ...(abandon ? { abandon_when: abandon } : {}), ...(limit ? { limit } : {}) };
};

const readEnd = (value: unknown, path: string, errors: ValidationError[]): AgendaEnd | null => {
  if (!isRecord(value)) return refuse(errors, path, "an end is {id, when, label?}", null);
  rejectUnknownKeys(value, END_KEYS, path, errors);
  const id = readId(value.id, `${path}.id`, "an end", errors);
  const when = value.when === undefined ? refuse(errors, `${path}.when`, "an end needs when: the event that ends the agenda", null) : readGate(value.when, `${path}.when`, errors);
  const label = value.label === undefined ? null : readPlain(value.label, `${path}.label`, errors, 60);
  return isSlug(id) && when ? { id, when, ...(label ? { label } : {}) } : null;
};

const uniqueIds = (items: ReadonlyArray<{ id: string }>, path: string, what: string, errors: ValidationError[]) =>
  items.forEach((item, index) => { if (items.findIndex((other) => other.id === item.id) !== index) addError(errors, `${path}.${index}.id`, `duplicate ${what} '${item.id}'`); });

const readList = <T,>(value: unknown, path: string, max: number, what: string, read: (entry: unknown, at: string) => T | null, errors: ValidationError[]): T[] | undefined => {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.length) return refuse(errors, path, `${what} is a non-empty list`, undefined);
  if (value.length > max) addError(errors, path, `an agenda has at most ${max} ${what}`);
  return value.map((entry, index) => read(entry, `${path}.${index}`)).filter((item): item is T => item !== null);
};

const readPriority = (value: unknown, path: string, errors: ValidationError[]): number | undefined =>
  (value === undefined ? undefined : isInt(value) && value >= 1 && value <= 5 ? value : refuse(errors, path, "priority is a whole number from 1 to 5", undefined));

export const readAgenda = (value: unknown, path: string, ctx: AgendaContext, errors: ValidationError[]): Agenda | null => {
  if (!isRecord(value)) return refuse(errors, path, "an agenda is {id, goal, steps, pace}", null);
  rejectUnknownKeys(value, AGENDA_KEYS, path, errors);
  const id = readId(value.id, `${path}.id`, "an agenda", errors);
  const goal = readText(value.goal, `${path}.goal`, errors);
  const methods = readList(value.methods, `${path}.methods`, AGENDA_METHODS_MAX, "methods", (entry, at) => readMethod(entry, at, ctx, errors), errors);
  if (methods && value.steps !== undefined) addError(errors, `${path}.steps`, "an agenda with methods keeps its steps inside each method: drop steps");
  const steps = methods ? [] : readSteps(value.steps, `${path}.steps`, ctx, errors);
  if (methods) uniqueIds(methods, `${path}.methods`, "method", errors);
  const ends = readList(value.ends, `${path}.ends`, AGENDA_ENDS_MAX, "ends", (entry, at) => readEnd(entry, at, errors), errors);
  if (ends) uniqueIds(ends, `${path}.ends`, "end", errors);
  const pace = isOneOf(value.pace, AGENDA_PACES) ? value.pace : refuse(errors, `${path}.pace`, "pace is per_chapter or per_n_boundaries", "per_n_boundaries" as const);
  const every = value.every === undefined ? undefined : isInt(value.every) && value.every >= 1 ? value.every : refuse(errors, `${path}.every`, "every is a whole number of at least 1", undefined);
  if (every !== undefined && pace !== "per_n_boundaries") addError(errors, `${path}.every`, "every applies to per_n_boundaries only");
  const priority = readPriority(value.priority, `${path}.priority`, errors);
  if (!goal || !isSlug(id) || (methods ? !methods.length : !steps.length)) return null;
  return {
    id, goal, steps, pace, ...(pace === "per_n_boundaries" ? { every: every ?? AGENDA_EVERY_DEFAULT } : {}), ...(priority !== undefined ? { priority } : {}),
    ...(methods?.length ? { methods } : {}), ...(ends?.length ? { ends } : {}),
  };
};

const code = (key: string, type: Quality["type"], rubric: string, extra: Partial<Quality> = {}): Quality => ({ key, type, source: "code", rubric, ...extra });

const stepCounters = (member: string, agenda: Agenda): Quality[] => (agenda.methods?.length
  ? agenda.methods.flatMap((method) => [
    code(methodStepKey(member, agenda.id, method.id), "int", `Steps of ${member}'s agenda ${agenda.id} done off stage by way ${method.id}`, { monotonic: true }),
    ...(method.steps.at(-1)?.repeat ? [code(methodRepeatsKey(member, agenda.id, method.id), "int", "Times this way's last step happened", { monotonic: true })] : []),
    code(agendaLeftKey(member, agenda.id, method.id), "int", `The boundary at which ${member} gave up way ${method.id}, once ever`, { latching: true, monotonic: true }),
  ])
  : [
    code(agendaStepKey(member, agenda.id), "int", `Steps of ${member}'s agenda ${agenda.id} done off stage`, { monotonic: true }),
    ...(agenda.steps.at(-1)?.repeat ? [code(agendaRepeatsKey(member, agenda.id), "int", "Times the agenda's last step happened", { monotonic: true })] : []),
  ]);

export const agendaQualities = (member: LifeMember): Quality[] => member.agenda.flatMap((agenda) => [
  ...stepCounters(member.id, agenda),
  code(agendaWaitKey(member.id, agenda.id), "int", "In-fiction boundaries since the agenda last moved, counted up to its pace (every)"),
  code(agendaChapterKey(member.id, agenda.id), "string", "The chapter the agenda last moved in"),
  ...(agenda.methods?.length
    ? [code(agendaMethodKey(member.id, agenda.id), "enum", `The way ${member.id} pursues agenda ${agenda.id} now`, { values: [...agenda.methods.map((method) => method.id), AGENDA_NO_METHOD] })]
    : []),
  ...(agenda.ends?.length
    ? [code(agendaEndKey(member.id, agenda.id), "enum", `How ${member.id}'s agenda ${agenda.id} ended, once ever`, { values: agenda.ends.map((end) => end.id), latching: true })]
    : []),
]);

const stepGates = (steps: readonly AgendaStep[], base: string): Array<[string, GateNode]> =>
  steps.flatMap((step, index): Array<[string, GateNode]> => (step.when ? [[`${base}.${index}.when`, step.when]] : []));

export const agendaGates = (member: LifeMember): Array<[string, GateNode]> => member.agenda.flatMap((agenda, at): Array<[string, GateNode]> => [
  ...stepGates(agenda.steps, `agenda.${at}.steps`),
  ...(agenda.methods ?? []).flatMap((method, index): Array<[string, GateNode]> => [
    ...stepGates(method.steps, `agenda.${at}.methods.${index}.steps`),
    ...(method.when ? [[`agenda.${at}.methods.${index}.when`, method.when] as [string, GateNode]] : []),
    ...(method.abandon_when ? [[`agenda.${at}.methods.${index}.abandon_when`, method.abandon_when] as [string, GateNode]] : []),
  ]),
  ...(agenda.ends ?? []).map((end, index): [string, GateNode] => [`agenda.${at}.ends.${index}.when`, end.when]),
]);

export const hasAgendaEnds = (member: LifeMember): boolean => member.agenda.some((agenda) => Boolean(agenda.ends?.length));

export const checkAgendaEnds = (member: LifeMember, path: string, start: Readonly<Record<string, PrimitiveValue>>, errors: ValidationError[]) =>
  member.agenda.forEach((agenda, at) => (agenda.ends ?? []).forEach((end, index) => {
    if (evaluateGate(end.when, { get: (key) => start[key] })) {
      addError(errors, `${path}.agenda.${at}.ends.${index}.when`, "this end's gate holds before anything happens, so the agenda would end at once");
    }
  }));
