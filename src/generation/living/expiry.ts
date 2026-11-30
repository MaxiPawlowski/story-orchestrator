import type { NormalizedStory } from "@engine/index";
import { isBranchStub, markBranched, stepDivergence, unmarkBranched, type DivergenceStep } from "./divergence";
import { dropOpsAfter, livingRaw } from "./fold";
import { createDivergenceState, type DivergenceReading, type DivergenceState, type LivingOp, type LivingRuntimeState } from "./types";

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

export function retireIfDue(
  story: NormalizedStory | null, state: { activeCheckpointId: string; visitedPath: readonly string[] } | null, living: LivingRuntimeState,
  at: { boundary: number; messageId: number },
): { living: LivingRuntimeState; note: [string, string] } | null {
  if (!story || !state || !living.authored) return null;
  const due = retirementDue(story, living, { activeId: state.activeCheckpointId, boundary: at.boundary, visited: state.visitedPath });
  if (!due) return null;
  const next = retireBranch(living, due, at);
  return livingRaw(next) ? { living: next, note: ["a branch nobody took was retired", `${due.stubId} from ${due.from}: ${due.why}; a fresh way can be prepared`] } : null;
}

export function stepPastBranch(previous: DivergenceState, activeId: string, reading: DivergenceReading, live: LiveBranch | null): DivergenceStep {
  if (!live) return stepDivergence(previous, activeId, reading);
  const step = stepDivergence({ ...previous, branchedFrom: previous.branchedFrom.filter((id) => id !== activeId) }, activeId, reading);
  const outrun = step.diverged && step.reason ? { outrun: { checkpointId: activeId, stubId: live.stubId, reason: `play went past the branch too: ${step.reason}` } } : {};
  return { state: { ...step.state, branchedFrom: previous.branchedFrom, ...outrun }, diverged: false, reason: null };
}

export function rollbackLiving(living: LivingRuntimeState, boundary: number): { state: LivingRuntimeState; dropped: LivingOp[] } {
  const { state: undone, dropped } = dropOpsAfter(living, boundary);
  const branches = undone.proposals.filter((proposal) => proposal.kind === "branch" && dropped.some((op) => op.proposalId === proposal.id))
    .map((proposal) => proposal.frontierId);
  const divergence = { ...withoutOutrun(unmarkBranched(undone.divergence ?? createDivergenceState(), branches)), streak: 0, lastTurn: -1 };
  return { state: reopenRetired({ ...undone, divergence }, dropped), dropped };
}
