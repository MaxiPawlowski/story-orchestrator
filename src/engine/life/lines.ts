import { PLAYER_REF } from "../agency";
import {
  AGENDA_ASKS_PLAYER, RELATIONSHIP_TOWARD_PLAYER, relationshipKey,
  type AgendaStep, type LifeMember, type NormalizedStory, type PrimitiveValue,
} from "../schema";
import { effectiveMood, isAway, whereabouts } from "./presence";
import { factionMemberLines } from "../factions/standing";
import { labelClause } from "./labels";
import { commitmentLines } from "./commitments";
import { agendaPlan, agendaTracks, openPlans, trackCount, type AgendaPlan } from "./agendaPlan";

type Values = Readonly<Record<string, PrimitiveValue>>;
type Read = Readonly<Record<string, unknown>>;

export const MEANWHILE_SHOWN = 3;
export const LIFE_BLOCK_HEADER = "What only you feel and do (private to you; never say the numbers):";

export const AGENDA_COPY = {
  aim: (goal: string) => `- Your aim: ${goal}`,
  way: (step: string) => `- Your way toward it for now: ${step}`,
  noWay: "- No way toward it is open to you right now.",
  ask: (name: string) => `- You could ask ${name} for help with it.`,
  limit: (limit: string) => `- A line you will not cross: ${limit}`,
};

const towardName = (story: NormalizedStory, toward: string): string =>
  (toward === RELATIONSHIP_TOWARD_PLAYER ? PLAYER_REF : story.roster.find((member) => member.id === toward)?.name ?? toward);

const relationshipLines = (story: NormalizedStory, member: LifeMember, values: Values, labelled = false): string[] => member.relationships.flatMap((relationship) =>
  relationship.axes.map((axis, at) => {
    const value = values[relationshipKey(member.id, relationship.toward, axis)];
    const shown = typeof value === "number" ? value : relationship.start;
    const label = relationship.label ? ` (${relationship.label})` : "";
    const labels = labelled && at === 0 ? labelClause(member.id, relationship, values) : "";
    return `- Your ${axis} toward ${towardName(story, relationship.toward)}${label}${labels}: ${shown} on a scale from ${relationship.range[0]} to ${relationship.range[1]}.`;
  }));

export const relationshipFeelings = (story: NormalizedStory, values: Values, memberId: string): string[] => {
  const member = story.life?.members.find((entry) => entry.id === memberId);
  return member ? relationshipLines(story, member, values).map((line) => line.replace(/^- Your /, "")) : [];
};

const meanwhileLines = (member: LifeMember, values: Values, publicOnly: boolean): string[] => member.agenda.flatMap((agenda) =>
  agendaPlan(member.id, agenda, values).done.filter((step) => !publicOnly || step.public).slice(-MEANWHILE_SHOWN).map((step) => step.text));

const askName = (story: NormalizedStory, asks: string): string => (asks === AGENDA_ASKS_PLAYER ? PLAYER_REF : story.roster.find((member) => member.id === asks)?.name ?? asks);

const planLines = (story: NormalizedStory, plan: AgendaPlan): string[] => {
  const aim = AGENDA_COPY.aim(plan.agenda.goal);
  if (plan.paused || !plan.adaptive) return [aim, ...(plan.next && !plan.paused ? [AGENDA_COPY.way(plan.next.step.text)] : [])];
  return [
    aim,
    plan.next ? AGENDA_COPY.way(plan.next.step.text) : AGENDA_COPY.noWay,
    ...(plan.next?.step.asks ? [AGENDA_COPY.ask(askName(story, plan.next.step.asks))] : []),
    ...(plan.method?.limit ? [AGENDA_COPY.limit(plan.method.limit)] : []),
  ];
};

export const openAgendaLines = (story: NormalizedStory, member: LifeMember, values: Values, on = true): string[] =>
  openPlans(member, values, on).flatMap((plan) => planLines(story, plan));

export const privateLifeLines = (story: NormalizedStory, values: Values, memberId: string, accepted: readonly string[] = [], boundary = 0, on = true,
  awayOnly = false): string => {
  const members = story.life?.members ?? [];
  const self = members.find((member) => member.id === memberId);
  const mood = self ? effectiveMood(self, values) : null;
  const offStage = !awayOnly || (self ? isAway(self, values) : true);
  const own = offStage ? [...(self ? meanwhileLines(self, values, false) : []), ...accepted] : [];
  const shared = members.filter((member) => member.id !== memberId).flatMap((member) => meanwhileLines(member, values, true))
    .map((text) => `- Meanwhile, as everyone knows: ${text}`);
  const lines = [
    ...(self ? relationshipLines(story, self, values, true) : []),
    ...factionMemberLines(story, values, memberId),
    ...commitmentLines(story, values, memberId, boundary, on),
    ...(mood ? [`- Your mood right now: ${mood}.`] : []),
    ...(self ? openAgendaLines(story, self, values, on) : []),
    ...own.map((text) => `- Meanwhile, off stage, you: ${text}`), ...shared,
  ];
  return lines.length ? [LIFE_BLOCK_HEADER, ...lines].join("\n") : "";
};

export const agendaWorldInfo = (story: NormalizedStory | null, values: Read): unknown[] =>
  (story?.life?.members ?? []).flatMap((member) => member.agenda.flatMap((agenda) =>
    agendaPlan(member.id, agenda, values).done.flatMap((step) => (step.effect?.world_info !== undefined ? [step.effect.world_info] : []))));

export interface LandedStep {
  memberId: string;
  agendaId: string;
  methodId?: string;
  index: number;
  step: AgendaStep;
  ref: string;
}

export const landedSteps = (story: NormalizedStory | null, before: Read, after: Read): LandedStep[] =>
  (story?.life?.members ?? []).flatMap((member) => member.agenda.flatMap((agenda) => agendaTracks(member.id, agenda).flatMap((track) => {
    const was = trackCount(track, before);
    const now = trackCount(track, after);
    if (now <= was || !track.steps.length) return [];
    const index = Math.min(track.steps.length - 1, now - 1);
    const methodId = track.method?.id;
    const ref = `${member.id}:${agenda.id}${methodId ? `/${methodId}` : ""}:${index}`;
    return [{ memberId: member.id, agendaId: agenda.id, ...(methodId ? { methodId } : {}), index, step: track.steps[index], ref }];
  })));

export const lifeMoved = (story: NormalizedStory | null, before: Read, after: Read): boolean => landedSteps(story, before, after).length > 0;

export interface LifeAuthorRow {
  id: string;
  name: string;
  away: string | null;
  mood: string | null;
  relationships: Array<{ key: string; toward: string; axis: string; value: number; range: [number, number] }>;
  agendas: Array<{ id: string; goal: string; done: number; of: number; next: string | null; method: string | null; left: string[]; end: string | null; paused: boolean }>;
}

export const lifeAuthorRows = (story: NormalizedStory, values: Values, on = true): LifeAuthorRow[] => (story.life?.members ?? []).map((member) => ({
  id: member.id,
  name: story.roster.find((entry) => entry.id === member.id)?.name ?? member.id,
  away: isAway(member, values) ? whereabouts(member, values) : null,
  mood: effectiveMood(member, values),
  relationships: member.relationships.flatMap((relationship) => relationship.axes.map((axis) => {
    const key = relationshipKey(member.id, relationship.toward, axis);
    const value = values[key];
    return { key, toward: relationship.toward, axis, value: typeof value === "number" ? value : relationship.start, range: relationship.range };
  })),
  agendas: member.agenda.map((agenda) => {
    const plan = agendaPlan(member.id, agenda, values, on);
    const track = plan.track;
    const done = track ? Math.min(track.steps.length, Number(values[track.stepKey] ?? 0)) : 0;
    const next = plan.ended || plan.paused ? null : track?.steps[done]?.text ?? null;
    return {
      id: agenda.id, goal: agenda.goal, done, of: track?.steps.length ?? 0, next,
      method: plan.method?.id ?? null, left: plan.left, end: plan.ended ? plan.ended.label ?? plan.ended.id : null, paused: plan.paused,
    };
  }),
}));
