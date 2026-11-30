import type { NormalizedStory } from "@engine/index";
import { isBranchStub, markBranched, unmarkBranched } from "./divergence";
import { createDivergenceState, type DivergenceState, type LivingOp, type LivingRuntimeState } from "./types";

export const LIVING_BRANCH_EXPIRY = 24;

export interface LiveBranch {
  stubId: string;
  appliedAt: number;
}

export interface Retirement {
  stubId: string;
  from: string;
  why: string;
}

export function liveBranch(story: NormalizedStory, living: LivingRuntimeState, activeId: string): LiveBranch | null {
  const stubId = (story.outgoingByCheckpoint[activeId] ?? []).map((transition) => transition.to).find(isBranchStub);
  if (!stubId) return null;
  const added = [...living.folded, ...living.ops].find((op) => op.kind === "add-stub" && op.checkpoint.id === stubId);
  return added ? { stubId, appliedAt: added.boundary } : null;
}

export interface RetirementAt {
  activeId: string;
  boundary: number;
  visited: readonly string[];
}

export function retirementDue(story: NormalizedStory, living: LivingRuntimeState, { activeId, boundary, visited }: RetirementAt): Retirement | null {
  const branch = liveBranch(story, living, activeId);
  if (!branch || visited.includes(branch.stubId)) return null;
  const outrun = living.divergence?.outrun;
  if (outrun && outrun.checkpointId === activeId && outrun.stubId === branch.stubId) return { stubId: branch.stubId, from: activeId, why: outrun.reason };
  const age = boundary - branch.appliedAt;
  return age >= LIVING_BRANCH_EXPIRY ? { stubId: branch.stubId, from: activeId, why: `its way in stayed unmet for ${age} boundaries` } : null;
}

const retiredCount = (living: LivingRuntimeState): number => [...living.folded, ...living.ops].filter((op) => op.kind === "retire-branch").length;

export function retireBranch(living: LivingRuntimeState, retirement: Retirement, at: { boundary: number; messageId: number }): LivingRuntimeState {
  const proposalId = `liv_r${retiredCount(living) + 1}`;
  const op: LivingOp = { kind: "retire-branch", stubId: retirement.stubId, from: retirement.from, id: `${proposalId}:0`, boundary: at.boundary, messageId: at.messageId, proposalId };
  const divergence = withoutOutrun(unmarkBranched(living.divergence ?? createDivergenceState(), [retirement.from]));
  return { ...living, ops: [...living.ops, op], divergence: { ...divergence, streak: 0 } };
}

export const reopenRetired = (living: LivingRuntimeState, dropped: readonly LivingOp[]): LivingRuntimeState => {
  const reopened = dropped.flatMap((op) => (op.kind === "retire-branch" ? [op.from] : []));
  if (!reopened.length) return living;
  const divergence = reopened.reduce((state, from) => markBranched(state, from), living.divergence ?? createDivergenceState());
  return { ...living, divergence };
};

export const withoutOutrun = (state: DivergenceState): DivergenceState => {
  const next = { ...state };
  delete next.outrun;
  return next;
};
