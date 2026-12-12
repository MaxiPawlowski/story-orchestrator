import { evaluateGate } from "../gates";
import {
  AGENDA_OPEN_SHOWN, AGENDA_PRIORITY_DEFAULT, agendaEndKey, agendaLeftKey, agendaMethodKey, agendaRepeatsKey, agendaStepKey, methodRepeatsKey, methodStepKey,
  type Agenda, type AgendaEnd, type AgendaMethod, type AgendaStep, type GateNode, type LifeMember, type PrimitiveValue,
} from "../schema";

type Read = Readonly<Record<string, unknown>>;

export interface AgendaTrack {
  method: AgendaMethod | null;
  steps: AgendaStep[];
  stepKey: string;
  repeatsKey: string;
}

export interface NextStep {
  step: AgendaStep;
  repeat: boolean;
  index: number;
}

export interface AgendaPlan {
  agenda: Agenda;
  adaptive: boolean;
  method: AgendaMethod | null;
  track: AgendaTrack | null;
  done: AgendaStep[];
  next: NextStep | null;
  ended: AgendaEnd | null;
  paused: boolean;
  moving: boolean;
  left: string[];
}

const num = (value: unknown): number => (typeof value === "number" ? value : 0);

const reader = (values: Read) => ({ get: (key: string) => values[key] as PrimitiveValue | undefined });

const holds = (gate: GateNode | undefined, values: Read, absent: boolean): boolean => (gate ? evaluateGate(gate, reader(values)) : absent);

export const isAdaptive = (agenda: Agenda): boolean => Boolean(agenda.methods?.length);

export const agendaTracks = (member: string, agenda: Agenda): AgendaTrack[] => (agenda.methods?.length
  ? agenda.methods.map((method) => ({ method, steps: method.steps, stepKey: methodStepKey(member, agenda.id, method.id), repeatsKey: methodRepeatsKey(member, agenda.id, method.id) }))
  : [{ method: null, steps: agenda.steps, stepKey: agendaStepKey(member, agenda.id), repeatsKey: agendaRepeatsKey(member, agenda.id) }]);

export const trackCount = (track: AgendaTrack, values: Read): number => Math.min(track.steps.length, num(values[track.stepKey])) + num(values[track.repeatsKey]);

export const trackDone = (track: AgendaTrack, values: Read): AgendaStep[] => {
  const steps = Math.min(track.steps.length, num(values[track.stepKey]));
  const last = track.steps.at(-1);
  const landed = track.steps.slice(0, steps);
  return [...landed, ...(last && !landed.includes(last) && num(values[track.repeatsKey]) > 0 ? [last] : [])];
};

export const trackNext = (track: AgendaTrack, values: Read): NextStep | null => {
  const done = num(values[track.stepKey]);
  if (done < track.steps.length) return { step: track.steps[done], repeat: false, index: done };
  const last = track.steps.at(-1);
  return last?.repeat ? { step: last, repeat: true, index: track.steps.length - 1 } : null;
};

export const agendaEnd = (member: string, agenda: Agenda, values: Read): AgendaEnd | null => {
  const id = values[agendaEndKey(member, agenda.id)];
  return typeof id === "string" ? agenda.ends?.find((end) => end.id === id) ?? null : null;
};

export const methodLeft = (member: string, agenda: Agenda, method: AgendaMethod, values: Read): boolean => typeof values[agendaLeftKey(member, agenda.id, method.id)] === "number";

export const storedMethod = (member: string, agenda: Agenda, values: Read): AgendaMethod | null => {
  const id = values[agendaMethodKey(member, agenda.id)];
  const method = agenda.methods?.find((entry) => entry.id === id) ?? null;
  return method && !methodLeft(member, agenda, method, values) ? method : null;
};

export const pickMethod = (member: string, agenda: Agenda, values: Read): AgendaMethod | null => (agenda.methods ?? [])
  .find((method) => !methodLeft(member, agenda, method, values) && holds(method.when, values, true) && !holds(method.abandon_when, values, false)) ?? null;

export const abandonsNow = (method: AgendaMethod, values: Read): boolean => holds(method.abandon_when, values, false);

export const firstEnd = (agenda: Agenda, values: Read): AgendaEnd | null => (agenda.ends ?? []).find((end) => holds(end.when, values, false)) ?? null;

export const agendaPlan = (member: string, agenda: Agenda, values: Read, on = true): AgendaPlan => {
  const tracks = agendaTracks(member, agenda);
  const adaptive = isAdaptive(agenda);
  const method = adaptive ? storedMethod(member, agenda, values) : null;
  const track = adaptive ? tracks.find((entry) => entry.method === method && method !== null) ?? null : tracks[0];
  const ended = agendaEnd(member, agenda, values);
  const paused = adaptive && !on;
  const next = track && !ended && !paused ? trackNext(track, values) : null;
  const done = [...tracks.filter((entry) => entry !== track), ...(track ? [track] : [])].flatMap((entry) => trackDone(entry, values));
  const left = (agenda.methods ?? []).filter((entry) => methodLeft(member, agenda, entry, values)).map((entry) => entry.id);
  return { agenda, adaptive, method, track, done, next, ended, paused, moving: next !== null, left };
};

export const showsOpen = (agenda: Agenda): boolean => isAdaptive(agenda) || agenda.priority !== undefined;

export const openPlans = (member: LifeMember, values: Read, on = true): AgendaPlan[] => member.agenda
  .map((agenda, order) => ({ plan: agendaPlan(member.id, agenda, values, on), order }))
  .filter(({ plan }) => showsOpen(plan.agenda) && !plan.ended && (plan.adaptive || plan.next !== null))
  .sort((left, right) => (right.plan.agenda.priority ?? AGENDA_PRIORITY_DEFAULT) - (left.plan.agenda.priority ?? AGENDA_PRIORITY_DEFAULT) || left.order - right.order)
  .slice(0, AGENDA_OPEN_SHOWN)
  .map(({ plan }) => plan);
