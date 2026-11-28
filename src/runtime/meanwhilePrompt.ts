import { PLAYER_REF, agendaStepKey, type Agenda, type LifeMember, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { renderGateText } from "@engine/gates";
import { agendaPlan, isAdaptive } from "@engine/life/agendaPlan";

export const MEANWHILE_TEXT_MAX = 200;
const LINE = /^MEANWHILE:\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*(.+?)\s*$/;
const NARRATES_PLAYER = /\b(?:you|your|yours|the player)\b/i;

export interface ParsedMeanwhile {
  memberId: string;
  agendaId: string;
  text: string;
}

export interface MeanwhileTarget {
  methodId?: string;
  step: number;
}

type Values = Readonly<Record<string, PrimitiveValue>>;

export interface MeanwhileParse {
  proposals: ParsedMeanwhile[];
  refused: Array<{ line: string; reason: string }>;
}

interface WindowLine { speaker: string; text: string }

interface PromptAgenda {
  member: LifeMember;
  agenda: Agenda;
  done: string[];
  next: string | null;
  way: string[];
}

const plainAgenda = (member: LifeMember, agenda: Agenda, values: Values): PromptAgenda => {
  const done = Math.min(agenda.steps.length, Number(values[agendaStepKey(member.id, agenda.id)] ?? 0));
  return { member, agenda, done: agenda.steps.slice(0, done).map((step) => step.text), next: agenda.steps[done]?.text ?? null, way: [] };
};

const adaptiveAgenda = (member: LifeMember, agenda: Agenda, values: Values, on: boolean): PromptAgenda | null => {
  const plan = agendaPlan(member.id, agenda, values, on);
  if (plan.ended || plan.paused || !plan.method) return null;
  const way = [`  the way it takes now: ${plan.method.id}`, ...(plan.method.when ? [`  this way holds while: ${renderGateText(plan.method.when)}`] : [])];
  return { member, agenda, done: plan.done.map((step) => step.text), next: plan.next?.step.text ?? null, way };
};

export const meanwhileTarget = (story: NormalizedStory, values: Values, memberId: string, agendaId: string, on = true): MeanwhileTarget | null => {
  const member = story.life?.members.find((entry) => entry.id === memberId);
  const agenda = member?.agenda.find((entry) => entry.id === agendaId);
  if (!member || !agenda) return null;
  const plan = agendaPlan(member.id, agenda, values, on);
  if (plan.ended || plan.paused || (plan.adaptive && !plan.method)) return null;
  const step = plan.track ? Number(values[plan.track.stepKey] ?? 0) : 0;
  return { ...(plan.method ? { methodId: plan.method.id } : {}), step };
};

const openAgendas = (story: NormalizedStory, values: Values, on: boolean): PromptAgenda[] => (story.life?.members ?? []).flatMap((member) =>
  member.agenda.flatMap((agenda) => {
    if (!isAdaptive(agenda) && !agendaPlan(member.id, agenda, values, on).ended) return [plainAgenda(member, agenda, values)];
    return isAdaptive(agenda) ? adaptiveAgenda(member, agenda, values, on) ?? [] : [];
  }));

export const buildMeanwhilePrompt = (story: NormalizedStory, values: Values, window: readonly WindowLine[], on = true): string => {
  const agendas = openAgendas(story, values, on).map(({ member, agenda, done, next, way }) => [
    `- ${member.id} | ${agenda.id} | goal: ${agenda.goal}`,
    ...way,
    ...(done.length ? [`  done so far: ${done.join("; ")}`] : []),
    ...(next ? [`  the author's next step: ${next}`] : []),
  ].join("\n"));
  return [
    `You suggest what characters of the story "${story.title}" did off stage, between scenes, for an author to review.`,
    "Rules: one short sentence per character at most; it must serve that agenda's goal and nothing else; never say what the player character does, says, "
      + "thinks or decides; never name a person, place or event that is not in the agenda or the recent chat; it changes nothing by itself.",
    "Agendas:",
    ...agendas,
    "Recent chat:",
    ...window.map((line) => `${line.speaker}: ${line.text}`),
    "Answer with lines `MEANWHILE: <member id> | <agenda id> | <sentence>`, or the single word NONE.",
  ].join("\n");
};

const refuseText = (text: string): string | null => {
  if (text.length > MEANWHILE_TEXT_MAX) return `longer than ${MEANWHILE_TEXT_MAX} characters`;
  if (text.includes(PLAYER_REF) || NARRATES_PLAYER.test(text)) return "narrates the player";
  return null;
};

export const parseMeanwhile = (reply: string, story: NormalizedStory, closed: (memberId: string, agendaId: string) => boolean = () => false): MeanwhileParse => {
  const proposals: ParsedMeanwhile[] = [];
  const refused: MeanwhileParse["refused"] = [];
  for (const raw of reply.split("\n").map((line) => line.trim()).filter(Boolean)) {
    if (/^NONE$/i.test(raw)) continue;
    const match = raw.match(LINE);
    if (!match) {
      refused.push({ line: raw, reason: "not a MEANWHILE line" });
      continue;
    }
    const [, memberId, agendaId, text] = match;
    const member = story.life?.members.find((entry) => entry.id === memberId);
    const reason = !member ? "no such member" : !member.agenda.some((agenda) => agenda.id === agendaId) ? "no such agenda"
      : closed(memberId, agendaId) ? "that plan has ended or has no way open" : refuseText(text)
      ?? (proposals.some((entry) => entry.memberId === memberId) ? "a second event for one member" : null);
    if (reason) refused.push({ line: raw, reason });
    else proposals.push({ memberId, agendaId, text });
  }
  return { proposals, refused };
};
