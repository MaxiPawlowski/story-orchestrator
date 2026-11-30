import type { EngineState, LivingAutonomy, NormalizedStory } from "@engine/index";
import type { LivingRuntimeState, ProposalStatus } from "@generation/living/types";

export interface LivingProposalRow {
  id: string;
  status: ProposalStatus;
  name: string;
  objective: string;
  reason: string;
  issues: string[];
  frontierId: string;
  anchorId: string;
  buildsOn: string | null;
  autonomy: LivingAutonomy;
  stale: boolean;
  at: string;
  branch: { why: string; prepared: boolean; convergeTo: string | null; fromName: string; toName: string } | null;
  scene?: LivingSceneRow | null;
  choice?: LivingChoiceRow | null;
}

export interface LivingChoiceRow {
  plannedAt: number;
  chosen: { id: string; kind: string; text: string; score: number } | null;
  offered: number;
  reasons: string[];
}

export interface LivingSceneRow {
  frontierId: string;
  fromName: string;
  plannedAt: number;
  chaos: number;
  odds: number;
  drawn: string;
  applied: string;
  focus?: string;
  changed?: string;
  advances?: string;
}

export interface LivingAuthorView {
  living: boolean;
  branching: boolean;
  enabled: boolean;
  autonomy: LivingAutonomy;
  horizon: number;
  frontierId: string | null;
  generated: number;
  reachedGenerated: number;
  chapters: number;
  ops: number;
  folded: number;
  passes: number;
  proposals: LivingProposalRow[];
  sceneTest?: boolean;
  sceneTests?: LivingSceneRow[];
}

export interface LivingView {
  canSave: boolean;
  author: LivingAuthorView | null;
  due?: boolean;
}

export interface LivingSliceInput {
  story: NormalizedStory | null;
  state: EngineState | null;
  living: LivingRuntimeState | undefined;
  authorView: boolean;
  enabled: boolean;
  branching: boolean;
  epoch: string | null;
}

type AuthorViewBuilder = (input: LivingSliceInput) => LivingAuthorView;

let buildAuthorView: AuthorViewBuilder | null = null;

export const installLivingAuthorView = (builder: AuthorViewBuilder) => { buildAuthorView = builder; };

export function livingSlice(input: LivingSliceInput): LivingView | null {
  const { story, state, living } = input;
  if (!story || !state) return null;
  const branched = (living?.proposals ?? []).some((proposal) => proposal.kind === "branch");
  const due = story.living ? input.enabled : input.branching && (story.outgoingByCheckpoint[state.activeCheckpointId] ?? []).length > 0;
  const flag = due ? { due: true } : {};
  if (!story.living && !branched) return due ? { canSave: false, author: null, ...flag } : null;
  if (!input.authorView) return story.living ? { canSave: true, author: null, ...flag } : (due ? { canSave: false, author: null, ...flag } : null);
  return { canSave: Boolean(story.living), author: buildAuthorView ? buildAuthorView(input) : null, ...flag };
}
