import type { BranchOutcome, DirectorOutcome } from "@generation/living/direct";
import { refusalLine, refusalOf } from "@generation/living/refusal";
import { choiceFor, chosenCandidate, type DirectorChoice } from "@generation/living/candidates";
import { LIVING_PROPOSAL_LIMIT, type DirectorProposal, type LivingRuntimeState } from "@generation/living/types";

export type ProposalBase = Omit<DirectorProposal, "status" | "anchorId" | "draft" | "ops" | "issues" | "reason" | "attempts">;

export const now = () => new Date().toISOString();

const LIVING_REPEAT_REFUSALS = 2;

const refusalShape = (issues: readonly string[]): string => issues.map((issue) => issue.replace(/\d+/g, "#")).sort().join("|");

export const repeatedRefusal = (frontierId: string, proposals: readonly DirectorProposal[], kind?: "branch"): string | null => {
  const failed = proposals.filter((proposal) => proposal.status === "failed" && proposal.frontierId === frontierId && proposal.kind === kind && proposal.issues.length);
  const last = failed.slice(-LIVING_REPEAT_REFUSALS);
  if (last.length < LIVING_REPEAT_REFUSALS) return null;
  const shape = refusalShape(last[0].issues);
  return last.every((proposal) => refusalShape(proposal.issues) === shape) ? last[0].issues[0] : null;
};

export class RepeatedRefusals {
  private noted: string | null = null;

  holds(frontierId: string, proposals: readonly DirectorProposal[], kind: "branch" | undefined, journal: (summary: string, note: string) => void): boolean {
    const repeated = repeatedRefusal(frontierId, proposals, kind), key = `${kind ?? "next"}:${frontierId}`;
    if (repeated && this.noted !== key) {
      this.noted = key;
      journal("living director stopped redrafting here",
        `${frontierId}: the same refusal came back ${LIVING_REPEAT_REFUSALS} times (${repeated}); it tries again at the next frontier`);
    }
    return Boolean(repeated);
  }
}

export function editedProposal(proposal: DirectorProposal, edit: { name?: string; objective?: string }): DirectorProposal | null {
  if (!proposal.draft) return null;
  const name = edit.name?.trim() || proposal.draft.anchor.name;
  const objective = edit.objective?.trim() || proposal.draft.anchor.objective;
  const ops = proposal.ops.map((op) => {
    if (op.kind === "add-checkpoint" && op.checkpoint.id === proposal.anchorId) return { ...op, checkpoint: { ...op.checkpoint, name, objective } };
    if (op.kind === "add-stub") return { ...op, checkpoint: { ...op.checkpoint, name: proposal.kind === "branch" ? name : `Toward ${name}`, objective } };
    return op;
  });
  return { ...proposal, ops, draft: { ...proposal.draft, anchor: { ...proposal.draft.anchor, name, objective } } };
}

export const isWaiting = (proposal: DirectorProposal) => proposal.status === "proposed" || proposal.status === "accepted";

export const patchProposal = (state: LivingRuntimeState, id: string, patch: Partial<DirectorProposal>): LivingRuntimeState =>
  ({ ...state, proposals: state.proposals.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)) });

export const proposalFrom = (outcome: DirectorOutcome | BranchOutcome, base: ProposalBase): DirectorProposal => {
  if (outcome.status === "ok") {
    const status = base.autonomy === "auto" ? "accepted" : "proposed";
    const anchorId = "anchorId" in outcome ? outcome.anchorId : outcome.stubId;
    return { ...base, status, anchorId, draft: outcome.draft, ops: outcome.ops, issues: [], reason: outcome.draft.reason, attempts: outcome.attempts };
  }
  const issues = outcome.status === "capped" ? [outcome.reason] : outcome.issues;
  const refusal = outcome.status === "capped" ? refusalOf("capped", issues) : outcome.refusal;
  return { ...base, status: "failed", anchorId: "", draft: null, ops: [], issues, refusal, reason: outcome.status, attempts: outcome.status === "capped" ? 0 : outcome.attempts };
};

export const repairedNote = (proposal: DirectorProposal): string =>
  (proposal.draft?.repaired?.length ? `; repaired: ${proposal.draft.repaired.join("; ")}` : "");

export const proposalJournal = (proposal: DirectorProposal, base: ProposalBase): [string, string] => {
  const what = base.prepared ? "another way forward" : base.kind === "branch" ? "a branch" : "the next turning point";
  if (proposal.status === "failed") return ["living director wrote nothing", `${proposal.refusal ? `${refusalLine(proposal.refusal)}: ` : ""}${proposal.issues.join("; ")}`];
  return [`living director ${base.autonomy === "auto" ? "wrote" : "proposed"} ${what}`,
    `after ${base.frontierId}: ${proposal.draft?.anchor.name ?? ""}${base.why ? ` (${base.why})` : ""}${repairedNote(proposal)}`];
};

export const candidateCheck = (choices: DirectorChoice[] | undefined, proposal: DirectorProposal): string[] => {
  const answer = proposal.kind === "branch" ? undefined : proposal.draft?.candidate;
  const expected = chosenCandidate(choiceFor(choices, proposal.frontierId))?.id;
  return answer && expected && answer.toLowerCase() !== expected.toLowerCase() ? [`the draft answers candidate '${answer}', not the recorded '${expected}'`] : [];
};

export const capProposals = (proposals: DirectorProposal[]): DirectorProposal[] => {
  const settled = proposals.filter((proposal) => !isWaiting(proposal)).slice(-LIVING_PROPOSAL_LIMIT);
  return proposals.filter((proposal) => isWaiting(proposal) || settled.includes(proposal));
};
