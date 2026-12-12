import { evaluateGate } from "../gates";
import {
  AGENDA_NO_METHOD, CLOCK_TIME_KEY, PARTY_LOCATION_KEY, TURN_OOC_KEY, agendaChapterKey, agendaEndKey, agendaLeftKey, agendaMethodKey, agendaWaitKey,
  moodAgeKey, moodKey, moodSceneKey, moodWasKey,
  type Agenda, type LifeMember, type NormalizedStory, type PrimitiveValue,
} from "../schema";
import type { DerivedQualityView } from "../engine";
import { latestPlayerLineIsOoc } from "../ooc";
import { clockWrites } from "./clock";
import { abandonsNow, agendaEnd, agendaTracks, firstEnd, isAdaptive, methodLeft, pickMethod, storedMethod, trackNext } from "./agendaPlan";

type Write = { q: string; v: PrimitiveValue };
type Values = Readonly<Record<string, PrimitiveValue>>;

const reader = (values: Values) => ({ get: (key: string) => values[key] });

const num = (value: PrimitiveValue | undefined): number => (typeof value === "number" ? value : 0);

export const sceneMarker = (values: Values): string => `${String(values[PARTY_LOCATION_KEY] ?? "")}|${String(values[CLOCK_TIME_KEY] ?? "")}`;

const stepWrites = (member: string, agenda: Agenda, values: Values, chapter: string, ooc: boolean): Write[] => {
  const waitKey = agendaWaitKey(member, agenda.id);
  const wait = Math.min(num(values[waitKey]) + (ooc ? 0 : 1), agenda.pace === "per_chapter" ? 0 : agenda.every ?? 1);
  const method = isAdaptive(agenda) ? storedMethod(member, agenda, values) : null;
  const track = agendaTracks(member, agenda).find((entry) => entry.method === method) ?? null;
  const next = track ? trackNext(track, values) : null;
  const paced = agenda.pace === "per_chapter" ? values[agendaChapterKey(member, agenda.id)] !== chapter : wait >= (agenda.every ?? 1);
  const ready = track && next && !ooc && paced && (!next.step.when || evaluateGate(next.step.when, reader(values)));
  if (!track || !next || !ready) return values[waitKey] === wait ? [] : [{ q: waitKey, v: wait }];
  const counter = next.repeat ? track.repeatsKey : track.stepKey;
  return [{ q: counter, v: num(values[counter]) + 1 }, { q: waitKey, v: 0 }, { q: agendaChapterKey(member, agenda.id), v: chapter }];
};

const methodWrites = (member: string, agenda: Agenda, values: Values, boundary: number): Write[] => {
  const key = agendaMethodKey(member, agenda.id);
  const current = agenda.methods?.find((method) => method.id === values[key]);
  const leaving = current && !methodLeft(member, agenda, current, values) && abandonsNow(current, values) ? [{ q: agendaLeftKey(member, agenda.id, current.id), v: boundary }] : [];
  const after = Object.fromEntries([...Object.entries(values), ...leaving.map((write) => [write.q, write.v])]) as Values;
  const chosen = pickMethod(member, agenda, after)?.id ?? AGENDA_NO_METHOD;
  return [...leaving, ...(chosen !== values[key] ? [{ q: key, v: chosen }] : [])];
};

const agendaWrites = (member: string, agenda: Agenda, values: Values, chapter: string, ooc: boolean, boundary: number, on: boolean): Write[] => {
  if (agendaEnd(member, agenda, values)) return [];
  const adaptive = isAdaptive(agenda);
  if (adaptive && !on) return [];
  const end = on ? firstEnd(agenda, values) : null;
  if (end) return [{ q: agendaEndKey(member, agenda.id), v: end.id }];
  const switched = adaptive ? methodWrites(member, agenda, values, boundary) : [];
  const after = switched.length ? Object.fromEntries([...Object.entries(values), ...switched.map((write) => [write.q, write.v])]) as Values : values;
  return [...switched, ...stepWrites(member, agenda, after, chapter, ooc)];
};

const moodWrites = (member: LifeMember, values: Values, versions: Values): Write[] => {
  if (!member.mood) return [];
  const version = versions[moodKey(member.id)];
  if (version === undefined) return [];
  if (version !== values[moodWasKey(member.id)]) {
    return [{ q: moodWasKey(member.id), v: version }, { q: moodAgeKey(member.id), v: 0 }, { q: moodSceneKey(member.id), v: sceneMarker(values) }];
  }
  return [{ q: moodAgeKey(member.id), v: num(values[moodAgeKey(member.id)]) + 1 }];
};


export const deriveLife = (story: NormalizedStory, view: DerivedQualityView, chat: readonly unknown[]): Write[] => {
  const life = story.life;
  if (!life) return [];
  const values = view.values;
  const versions = (view.versions ?? {}) as Values;
  const ooc = latestPlayerLineIsOoc(chat, view.lastMessageId);
  const chapter = story.chapterByCheckpoint?.[view.activeCheckpointId] ?? "";
  const on = view.agendas !== false;
  return [
    ...(story.qualityByKey[TURN_OOC_KEY] ? [{ q: TURN_OOC_KEY, v: ooc }] : []),
    ...life.members.flatMap((member) => [
      ...member.agenda.flatMap((agenda) => agendaWrites(member.id, agenda, values, chapter, ooc, view.boundary + 1, on)),
      ...moodWrites(member, values, versions),
    ]),
    ...(life.clock ? clockWrites(life.clock, life.calendar, view) : []),
  ];
};
