import { unitDraw, type ChancePart } from "@engine/chance";
import type { PlayerSpan } from "@engine/index";
import { namesAny } from "@pacing/focus";
import type { PressureNearness } from "@engine/pressures";

export const CANDIDATE_KINDS = ["consequence", "npc-goal", "pressure", "relationship", "recover"] as const;
export type CandidateKind = (typeof CANDIDATE_KINDS)[number];
export const CANDIDATE_CAP = 6;
export const CANDIDATE_REPEAT_WINDOW = 3;
export const CANDIDATE_WEIGHTS = { cause: 3, urgency: 1, repeat: 1.5, focus: 0.5 } as const;
export const CANDIDATE_URGENCY = { consequence: 0.7, recover: 0.2, relationshipPerStep: 0.25 } as const;
export const RELATIONSHIP_MIN_STEPS = 2;
export const CHOICE_DRAW_TAG = "director-choice";
export const QUEST_ENDED_TEXT = "a quest ended";
export const RECOVER_TEXT = "after the last peak: room to explore or recover, with no new demand pressed on the player";
export const NO_CANDIDATE_REASON = "no candidate: the director writes as it would with the switch off";

export interface CandidateCause {
  boundary: number;
  ref: string;
  playerSpan?: PlayerSpan;
}

export interface CandidateSeed {
  source: string;
  kind: CandidateKind;
  text: string;
  cause: CandidateCause[];
  urgency: number;
}

export interface DirectorCandidate extends CandidateSeed {
  id: string;
  repeats: number;
  score: number;
}

export interface DirectorChoice {
  frontierId: string;
  plannedAt: number;
  messageId: number;
  since: number;
  candidates: DirectorCandidate[];
  chosen: string | null;
  unit: number;
  reasons: string[];
}

export interface ConsequenceSource {
  boundary: number;
  id: string;
  label: string;
  causes: CandidateCause[];
}

export interface RelationshipMove {
  holder: string;
  toward: string;
  axis: string;
  steps: number;
}

export interface CandidateSources {
  consequences: readonly ConsequenceSource[];
  relationships: readonly RelationshipMove[];
  afterPeak: boolean;
  pressures?: readonly PressureNearness[];
}

export interface ChoiceIds {
  chatId: string;
  storyId: string;
}

export interface ChooseInput {
  ids: ChoiceIds;
  frontierId: string;
  plannedAt: number;
  messageId: number;
  since: number;
  sources: CandidateSources;
  unknownNames: readonly string[];
  scrub: (text: string) => string;
  prior: readonly DirectorChoice[];
  focus?: string;
}

const kept = (text: string, scrub: (text: string) => string): boolean => scrub(text).trim() === text.trim();

export const playerCaused = (seed: Pick<CandidateSeed, "cause">): boolean => seed.cause.some((cause) => Boolean(cause.playerSpan));

const consequenceSeed = (source: ConsequenceSource, scrub: (text: string) => string): CandidateSeed => {
  const label = kept(source.label, scrub) ? source.label : QUEST_ENDED_TEXT;
  const by = playerCaused({ cause: source.causes }) ? "the player's own act led to this" : "it followed from what the story set up";
  return { source: `c:${source.id}@${source.boundary}`, kind: "consequence", text: `${label} (${by})`, cause: source.causes, urgency: CANDIDATE_URGENCY.consequence };
};

const relationshipSeed = (move: RelationshipMove): CandidateSeed => ({
  source: `r:${move.holder}:${move.toward}:${move.axis}`, kind: "relationship",
  text: `${move.holder}'s ${move.axis} toward ${move.toward} ${move.steps > 0 ? "rose" : "fell"} by ${Math.abs(move.steps)} steps`,
  cause: [], urgency: Math.min(1, Math.abs(move.steps) * CANDIDATE_URGENCY.relationshipPerStep),
});

export const PRESSURE_NEXT_TEXT = "its next turn";

const pressureSeed = (near: PressureNearness, scrub: (text: string) => string): CandidateSeed => {
  const next = near.cue && kept(near.cue, scrub) ? near.cue : PRESSURE_NEXT_TEXT;
  return { source: `p:${near.id}`, kind: "pressure", text: `${near.label} is building toward ${next} (unresolved, nobody has stopped it)`, cause: [], urgency: Math.min(1, near.urgency) };
};

export function buildCandidates(sources: CandidateSources, unknownNames: readonly string[], scrub: (text: string) => string): CandidateSeed[] {
  const seeds = [
    ...sources.consequences.map((source) => consequenceSeed(source, scrub)),
    ...sources.relationships.filter((move) => Math.abs(move.steps) >= RELATIONSHIP_MIN_STEPS).map(relationshipSeed),
    ...(sources.pressures ?? []).map((near) => pressureSeed(near, scrub)),
    ...(sources.afterPeak ? [{ source: "recover", kind: "recover" as const, text: RECOVER_TEXT, cause: [], urgency: CANDIDATE_URGENCY.recover }] : []),
  ];
  const seen = new Set<string>();
  return seeds.filter((seed) => {
    if (seen.has(seed.source) || !kept(seed.text, scrub) || namesAny(seed.text, unknownNames)) return false;
    seen.add(seed.source);
    return true;
  });
}

const chosenKinds = (prior: readonly DirectorChoice[]): CandidateKind[] => [...prior].sort((left, right) => left.plannedAt - right.plannedAt)
  .flatMap((choice) => choice.candidates.find((candidate) => candidate.id === choice.chosen)?.kind ?? []).slice(-CANDIDATE_REPEAT_WINDOW);

const words = (text: string): Set<string> => new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 5));

export const touchesFocus = (text: string, focus: string | undefined): boolean => {
  if (!focus) return false;
  const shared = words(focus);
  return [...words(text)].some((word) => shared.has(word));
};

export const candidateScore = (seed: CandidateSeed, repeats: number, focus?: string): number =>
  (playerCaused(seed) ? CANDIDATE_WEIGHTS.cause : 0) + seed.urgency * CANDIDATE_WEIGHTS.urgency - repeats * CANDIDATE_WEIGHTS.repeat
  + (touchesFocus(seed.text, focus) ? CANDIDATE_WEIGHTS.focus : 0);

const compare = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

export function scoreCandidates(seeds: readonly CandidateSeed[], prior: readonly DirectorChoice[], focus?: string): DirectorCandidate[] {
  const kinds = chosenKinds(prior);
  return seeds.map((seed) => {
    const repeats = kinds.filter((kind) => kind === seed.kind).length;
    return { ...seed, id: "", repeats, score: Math.round(candidateScore(seed, repeats, focus) * 1000) / 1000 };
  }).sort((left, right) => right.score - left.score || compare(left.source, right.source))
    .slice(0, CANDIDATE_CAP).map((candidate, index) => ({ ...candidate, id: `w${index + 1}` }));
}

export const choiceDrawParts = (ids: ChoiceIds, frontierId: string, plannedAt: number): ChancePart[] => [ids.chatId, ids.storyId, frontierId, plannedAt, CHOICE_DRAW_TAG];

const reasonOf = (candidate: DirectorCandidate): string => `${candidate.id} ${candidate.kind}: score ${candidate.score}`
  + `${playerCaused(candidate) ? ", a player cause" : ""}, urgency ${candidate.urgency.toFixed(2)}, repeats ${candidate.repeats}`;

export function chooseCandidate(input: ChooseInput): DirectorChoice {
  const candidates = scoreCandidates(buildCandidates(input.sources, input.unknownNames, input.scrub), input.prior, input.focus);
  const unit = unitDraw(choiceDrawParts(input.ids, input.frontierId, input.plannedAt));
  const top = candidates.filter((candidate) => candidates[0] && candidate.score === candidates[0].score);
  const chosen = top.length ? top[Math.min(top.length - 1, Math.floor(unit * top.length))] : null;
  const reasons = chosen ? [reasonOf(chosen), ...(top.length > 1 ? [`seeded tie-break among ${top.map((candidate) => candidate.id).join(", ")}`] : [])] : [NO_CANDIDATE_REASON];
  return {
    frontierId: input.frontierId, plannedAt: input.plannedAt, messageId: input.messageId, since: input.since, candidates, chosen: chosen?.id ?? null, unit, reasons,
  };
}

export const choiceFor = (records: readonly DirectorChoice[] | undefined, frontierId: string): DirectorChoice | null =>
  records?.find((record) => record.frontierId === frontierId) ?? null;

export const chosenCandidate = (choice: DirectorChoice | null | undefined): DirectorCandidate | null =>
  (choice?.chosen ? choice.candidates.find((candidate) => candidate.id === choice.chosen) ?? null : null);

export const choiceSince = (prior: readonly DirectorChoice[], frontierId: string): number =>
  prior.filter((choice) => choice.frontierId !== frontierId).reduce((latest, choice) => Math.max(latest, choice.plannedAt), -1);

export const dropChoicesAfter = (records: readonly DirectorChoice[], boundary: number): DirectorChoice[] => records.filter((record) => record.plannedAt <= boundary);

export function retainChoices(records: readonly DirectorChoice[], floor: number, replannable: (frontierId: string) => boolean): DirectorChoice[] {
  const recent = new Set([...records].sort((left, right) => left.plannedAt - right.plannedAt).slice(-CANDIDATE_REPEAT_WINDOW));
  return records.filter((record) => record.plannedAt >= floor || recent.has(record) || replannable(record.frontierId));
}

export interface CandidateAnswer {
  expected: string;
  answer?: string;
}

export const candidateIssues = (check: CandidateAnswer | undefined): string[] => {
  if (!check) return [];
  const answer = check.answer?.trim();
  if (!answer) return [`the draft must name the candidate it answers ("candidate": "${check.expected}")`];
  return answer.toLowerCase() === check.expected.toLowerCase() ? [] : [`the draft answers candidate '${answer}', but the world answers '${check.expected}' now`];
};

export const candidateLine = (candidate: Pick<DirectorCandidate, "id" | "text">): string =>
  `What the world answers now (candidate ${candidate.id}): ${candidate.text}. Write the next turning point as the world's answer to this, as world pressure, `
  + `never as the player's act. Add "candidate": "${candidate.id}" to your JSON.`;

export const choiceShown = (choice: DirectorChoice | null, unknownNames: readonly string[], scrub: (text: string) => string): DirectorCandidate | null => {
  const chosen = chosenCandidate(choice);
  return chosen && kept(chosen.text, scrub) && !namesAny(chosen.text, unknownNames) ? chosen : null;
};
