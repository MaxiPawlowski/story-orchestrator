import { isLivingId, LIVING_OPENING_ID, type EngineState, type NormalizedStory } from "@engine/index";
import { findFrontier, livingAutonomy, livingChapters, livingHorizon } from "@generation/living/frontier";
import { sceneTestFor, type SceneTestRecord } from "@generation/living/sceneTest";
import { choiceFor, chosenCandidate, type DirectorChoice } from "@generation/living/candidates";
import type { LivingAuthorView, LivingChoiceRow, LivingProposalRow, LivingSceneRow, LivingSliceInput } from "./livingSnapshot";

const choiceRow = (record: DirectorChoice | null): LivingChoiceRow | null => {
  if (!record) return null;
  const chosen = chosenCandidate(record);
  return {
    plannedAt: record.plannedAt, offered: record.candidates.length, reasons: record.reasons,
    chosen: chosen ? { id: chosen.id, kind: chosen.kind, text: chosen.text, score: chosen.score } : null,
  };
};

const LIVING_PROPOSALS_SHOWN = 8;

export function livingAuthorView(input: LivingSliceInput): LivingAuthorView {
  const { living } = input;
  const story = input.story as NormalizedStory;
  const state = input.state as EngineState;
  const nameOf = (id: string | null | undefined) => (id ? story.checkpointById[id]?.name ?? id : "");
  const generated = story.checkpoints.filter((checkpoint) => checkpoint.type === "anchor" && isLivingId(checkpoint.id) && checkpoint.id !== LIVING_OPENING_ID);
  const reached = new Set([...state.visitedPath, state.activeCheckpointId]);
  const sceneRow = (record: SceneTestRecord | null, draft?: { changed?: string[]; advances?: string } | null): LivingSceneRow | null => (record ? {
    frontierId: record.frontierId, fromName: nameOf(record.frontierId), plannedAt: record.plannedAt, chaos: record.chaos, odds: record.p, drawn: record.drawn, applied: record.applied,
    ...(record.focus ? { focus: record.focus } : {}), ...(draft?.changed?.length ? { changed: draft.changed.join(", ") } : {}), ...(draft?.advances ? { advances: draft.advances } : {}),
  } : null);
  const proposals = (living?.proposals ?? []).slice(-LIVING_PROPOSALS_SHOWN).reverse().map((proposal): LivingProposalRow => ({
    id: proposal.id, status: proposal.status, name: proposal.draft?.anchor.name ?? "", objective: proposal.draft?.anchor.objective ?? "",
    reason: proposal.reason, issues: proposal.issues, frontierId: proposal.frontierId, anchorId: proposal.anchorId, buildsOn: proposal.draft?.buildsOn ?? null,
    autonomy: proposal.autonomy, stale: (proposal.status === "proposed" || proposal.status === "accepted") && proposal.epoch !== input.epoch, at: proposal.at,
    branch: proposal.kind === "branch"
      ? { why: proposal.why ?? "", prepared: proposal.prepared === true, convergeTo: proposal.convergeTo ?? null, fromName: nameOf(proposal.frontierId), toName: nameOf(proposal.convergeTo) }
      : null,
    scene: proposal.kind === "branch" ? null : sceneRow(sceneTestFor(living?.sceneTests, proposal.frontierId), proposal.draft),
    choice: proposal.kind === "branch" ? null : choiceRow(choiceFor(living?.choices, proposal.frontierId)),
  }));
  return {
    living: Boolean(story.living),
    branching: input.branching,
    enabled: input.enabled,
    autonomy: livingAutonomy(story),
    horizon: story.living ? livingHorizon(story.living) : 0,
    frontierId: story.living ? findFrontier(story, state.activeCheckpointId)?.frontierId ?? null : null,
    generated: generated.length,
    reachedGenerated: generated.filter((checkpoint) => reached.has(checkpoint.id)).length,
    chapters: livingChapters(story).length,
    ops: living?.ops.length ?? 0,
    folded: living?.folded.length ?? 0,
    passes: living?.passes ?? 0,
    proposals,
    sceneTest: Boolean(story.living?.scene_test),
    sceneTests: (living?.sceneTests ?? []).slice(-LIVING_PROPOSALS_SHOWN).reverse().flatMap((record) => sceneRow(record) ?? []),
  };
}
