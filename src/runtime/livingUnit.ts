import { LIVING_OPENING_ID, type EngineState, type NormalizedStory } from "@engine/index";
import { livingChapterSize } from "@engine/validate/living";
import { awayMembers } from "@engine/life/presence";
import { gameLayer } from "@engine/validate/gameLayer";
import type { ModelCall } from "@extraction/modelRoute";
import { runBranch, runDirector, type BranchOutcome, type DirectorJudge, type DirectorOutcome } from "@generation/living/direct";
import { exitDescriptions } from "@generation/living/divergence";
import { livingChapters } from "@generation/living/frontier";
import { planChapter, suggestedTension, usesLivingChapters } from "@generation/living/plan";
import type { DirectorInput } from "@generation/living/prompt";
import { sceneSignal, type SceneTestRecord } from "@generation/living/sceneTest";
import type { DirectorCandidate } from "@generation/living/candidates";
import type { LivingInputs } from "./livingInputs";
import { situationsOn } from "./situationSwitch";

export { livingExportId, projectLivingExport } from "@generation/living/export";

export interface DirectNextInput {
  story: NormalizedStory;
  raw: Record<string, unknown>;
  frontierId: string;
  state: EngineState;
  sealsOn: boolean;
  inputs: LivingInputs;
  model: ModelCall;
  signal?: AbortSignal;
  debugResponse: string | null;
  sceneTest?: SceneTestRecord | null;
  choice?: DirectorCandidate | null;
  leads?: boolean;
  judgeCritic?: DirectorJudge;
  recent?: string[];
}

const MAX_PLANS = 8;

export const directorGuard = (inputs: LivingInputs) => ({
  playerNames: inputs.playerNames, restatesSecret: inputs.restatesSecret, ...(inputs.namesUnknown ? { namesUnknown: inputs.namesUnknown } : {}),
});

export function absentMembers(story: NormalizedStory, values: EngineState["blackboard"]["values"], enabled: readonly string[] = []): string[] {
  const away = new Set(awayMembers(story, values));
  return story.roster.filter((member) => away.has(member.id) || (enabled.length > 0 && !enabled.includes(member.id)))
    .flatMap((member) => [member.id, ...(member.name ? [member.name] : [])]);
}

const situationLines = (story: NormalizedStory, state: EngineState, scrub: (text: string) => string): string[] =>
  (situationsOn() && story.quests?.some((quest) => quest.stakes || quest.stakeholders?.length)
    ? (gameLayer()?.situations.situationDirectorLines(story, state.blackboard.values) ?? []).map((line) => scrub(line).trim()).filter(Boolean) : []);

export function directorInput(input: DirectNextInput): DirectorInput {
  const { story, state, inputs, frontierId } = input;
  const living = story.living;
  const frontier = story.checkpointById[frontierId];
  const cast = (living?.cast?.length ? story.roster.filter((member) => living.cast?.includes(member.id)) : story.roster)
    .map((member) => ({ name: member.name ?? member.id, ...(member.role ? { role: member.role } : {}), ...(member.drive ? { drive: member.drive } : {}) }));
  const promised = story.life ? gameLayer()?.life.commitmentHooks(story, state.blackboard.values) ?? [] : [];
  const plans = [...promised, ...story.roster.flatMap((member) => (member.agenda ?? []).map((agenda) => `${member.name ?? member.id}: ${agenda.goal}`))].slice(0, MAX_PLANS);
  const plan = planChapter(story, frontierId, { sealsOn: input.sealsOn, final: false, newChapter: false });
  const size = living ? livingChapterSize(living) : [3, 5] as [number, number];
  const chapterNumber = usesLivingChapters(story) ? Math.max(1, livingChapters(story).length) : 1;
  const latched = state.blackboard.latched ?? {};
  const qualities = story.qualities
    .filter((quality) => quality.source === "extractor" && quality.key !== "tension_current")
    .map((quality) => ({
      key: quality.key, type: quality.type, rubric: quality.rubric, ...(quality.values ? { values: quality.values } : {}),
      ...(state.blackboard.values[quality.key] !== undefined ? { value: state.blackboard.values[quality.key] } : {}),
      ...(latched[quality.key] ? { latched: true } : {}),
    }));
  const standing = story.factions?.length ? gameLayer()?.factions.factionDirectorLines(story, state.blackboard.values) ?? [] : [];
  const situations = situationLines(story, state, inputs.scrub);
  const scene = sceneSignal(input.sceneTest ?? null);
  const path = state.visitedPath.filter((id) => story.checkpointById[id]?.type === "anchor" || id === LIVING_OPENING_ID).map((id) => story.checkpointById[id]?.name ?? id);
  return {
    title: story.title,
    premise: living?.premise ?? story.description,
    ...(living?.tone ? { tone: living.tone } : {}),
    ...(story.player?.role ? { playerRole: story.player.role } : {}),
    cast,
    path,
    frontier: { id: frontierId, name: frontier?.name ?? frontierId, objective: frontier?.objective ?? "" },
    canon: inputs.canon,
    openThreads: inputs.openThreads,
    resolvedThreads: inputs.resolvedThreads,
    plans: [...plans, ...inputs.plans].slice(0, MAX_PLANS),
    ...(standing.length ? { standing } : {}),
    ...(situations.length ? { situations } : {}),
    refused: inputs.refused,
    qualities,
    tension: { suggested: suggestedTension(story, plan.anchorsInChapter), current: inputs.tension },
    chapter: { number: chapterNumber, anchorsIn: plan.anchorsInChapter, size, mayClose: plan.anchorsInChapter >= size[0] && usesLivingChapters(story) },
    ending: { finalAllowed: false, finalRequired: false },
    ...(scene ? { sceneTest: scene } : {}),
    ...(input.leads ? { leads: true } : {}),
    ...(input.choice ? { choice: { id: input.choice.id, text: input.choice.text } } : {}),
    ...(input.recent?.length ? { recent: input.recent } : {}),
  };
}

export async function directNext(input: DirectNextInput): Promise<DirectorOutcome> {
  return runDirector({
    story: input.story, raw: input.raw, frontierId: input.frontierId, values: input.state.blackboard.values, latched: input.state.blackboard.latched ?? {},
    sealsOn: input.sealsOn, input: directorInput(input), guard: directorGuard(input.inputs), critic: true,
    absent: absentMembers(input.story, input.state.blackboard.values, input.inputs.enabled),
    ...(input.judgeCritic ? { judgeCritic: input.judgeCritic } : {}),
  }, input.model, { role: "authoring", pass: "living", ...(input.signal ? { signal: input.signal } : {}), debugResponse: input.debugResponse, refuseIncomplete: true });
}

export interface BranchNextInput {
  story: NormalizedStory;
  raw: Record<string, unknown>;
  sourceId: string;
  targetId: string;
  branchId: string;
  state: EngineState;
  why: string;
  prepared?: boolean;
  recent: string[];
  inputs: LivingInputs;
  model: ModelCall;
  signal?: AbortSignal;
  debugResponse: string | null;
  judgeCritic?: DirectorJudge;
}

export async function branchNext(input: BranchNextInput): Promise<BranchOutcome> {
  const { story, state, sourceId, targetId } = input;
  const director = directorInput({
    story, raw: input.raw, frontierId: sourceId, state, sealsOn: true, inputs: input.inputs, model: input.model, debugResponse: input.debugResponse, recent: input.recent,
  });
  const target = story.checkpointById[targetId];
  const context = {
    recent: input.recent, why: input.why, ...(input.prepared ? { prepared: true } : {}), exits: exitDescriptions(story, sourceId).map((exit) => exit.text),
    convergeTo: { name: target?.name ?? targetId, objective: target?.objective ?? "" },
  };
  return runBranch({
    story, raw: input.raw, frontierId: sourceId, targetId, branchId: input.branchId, context, values: state.blackboard.values, latched: state.blackboard.latched ?? {},
    input: director, guard: directorGuard(input.inputs), critic: true,
    absent: absentMembers(story, state.blackboard.values, input.inputs.enabled),
    ...(input.judgeCritic ? { judgeCritic: input.judgeCritic } : {}),
  }, input.model, { role: "authoring", pass: "living", ...(input.signal ? { signal: input.signal } : {}), debugResponse: input.debugResponse, refuseIncomplete: true });
}
