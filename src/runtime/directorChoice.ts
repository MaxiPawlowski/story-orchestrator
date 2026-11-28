import { relationshipKey, RELATIONSHIP_TOWARD_PLAYER, type BoundaryLogEntry, type EngineState, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { relaxActive, type TensionPoint } from "@pacing/arc";
import {
  chooseCandidate, choiceSince, type CandidateSources, type ChoiceIds, type ConsequenceSource, type DirectorChoice, type RelationshipMove,
} from "@generation/living/candidates";
import { buildStoryRecord, recordLabel, type StoryRecordSources } from "./storyRecord";
import { gameLayer } from "@engine/validate/gameLayer";

export interface ChoiceSources extends Pick<StoryRecordSources, "refs" | "ledger" | "echoes" | "rumors"> {
  log: readonly BoundaryLogEntry[];
  recordOn: boolean;
  tension: readonly TensionPoint[];
  pressuresOn?: boolean;
}

export interface ChoicePlanInput {
  story: NormalizedStory;
  state: EngineState;
  frontierId: string;
  ids: ChoiceIds;
  sources: ChoiceSources;
  unknownNames: readonly string[];
  scrub: (text: string) => string;
  prior: readonly DirectorChoice[];
  focus?: string;
}

type Values = Readonly<Record<string, PrimitiveValue>>;

export function consequenceSources(story: NormalizedStory, sources: ChoiceSources, since: number, now: number): ConsequenceSource[] {
  if (!sources.recordOn || now <= since) return [];
  const rows = buildStoryRecord({ ...sources, story, roster: story.roster.map((member) => member.id) }, { from: since + 1, to: now });
  return rows.filter((row) => row.event.kind === "resolution" || row.event.kind === "consequence").map((row) => ({
    boundary: row.boundary, id: `${row.event.kind}:${row.event.id}`, label: recordLabel(story, row),
    causes: row.causes.map((cause) => ({ boundary: row.boundary, ref: cause.key, ...(cause.playerSpan ? { playerSpan: cause.playerSpan } : {}) })),
  }));
}

const valuesAt = (log: readonly BoundaryLogEntry[], since: number): Values | null =>
  (since < 0 ? null : [...log].reverse().find((entry) => entry.boundary <= since)?.after.blackboard.values ?? null);

export function relationshipMoves(story: NormalizedStory, log: readonly BoundaryLogEntry[], values: Values, since: number): RelationshipMove[] {
  const before = valuesAt(log, since);
  const nameOf = (id: string) => (id === RELATIONSHIP_TOWARD_PLAYER ? "the player" : story.roster.find((member) => member.id === id)?.name ?? id);
  return (story.life?.members ?? []).flatMap((member) => member.relationships.flatMap((relationship) => relationship.axes.flatMap((axis) => {
    const key = relationshipKey(member.id, relationship.toward, axis);
    const read = (from: Values | null) => (typeof from?.[key] === "number" ? from[key] as number : relationship.start);
    const steps = Math.trunc((read(values) - read(before)) / Math.max(1, relationship.step));
    return steps ? [{ holder: nameOf(member.id), toward: nameOf(relationship.toward), axis, steps }] : [];
  })));
}

export function candidateSources(input: ChoicePlanInput, since: number): CandidateSources {
  const { story, state, sources } = input;
  return {
    consequences: consequenceSources(story, sources, since, state.boundary),
    relationships: relationshipMoves(story, sources.log, state.blackboard.values, since),
    afterPeak: relaxActive(sources.tension, sources.log),
    pressures: sources.pressuresOn === false || !story.quests?.some((quest) => quest.pressures?.length) ? []
      : gameLayer()?.situations.pressureNearness(story, state.blackboard.values) ?? [],
  };
}

export function planDirectorChoice(input: ChoicePlanInput): DirectorChoice {
  const since = choiceSince(input.prior, input.frontierId);
  return chooseCandidate({
    ids: input.ids, frontierId: input.frontierId, plannedAt: input.state.boundary, messageId: input.state.lastMessageId, since,
    sources: candidateSources(input, since), unknownNames: input.unknownNames, scrub: input.scrub, prior: input.prior, ...(input.focus ? { focus: input.focus } : {}),
  });
}
