import { isValidationErrorList, parseStory, type ApplyQueueEntry, type EngineState, type NormalizedStory, type Story } from "@engine/index";
import { focusCandidates } from "@pacing/focus";
import { directorDisclosure } from "@generation/living/disclosure";
import type { ModelCall, SchedulerJob } from "@extraction/index";
import type { BranchOutcome, DirectorJudge, DirectorOutcome } from "@generation/living/direct";
import {
  branchTarget, divergenceSkip, followsPlayer, hasLiveBranch, latestPlayerTurn, markBranched, nextBranchId, stepDivergence, unmarkBranched,
  type DivergenceAnswer,
} from "@generation/living/divergence";
import { compactOps, dropOpsAfter, graphEpoch, livingRaw } from "@generation/living/fold";
import { liveBranch, reopenRetired, retireBranch, retirementDue, withoutOutrun } from "@generation/living/expiry";
import { findFrontier, livingAutonomy } from "@generation/living/frontier";
import { checkDirectorOps } from "@generation/living/plan";
import { guardDraft } from "@generation/living/guard";
import { dropSceneTestsAfter, planSceneTest, retainSceneTests, sceneTestFor, sceneTextsSafe, type SceneIds, type SceneTestRecord } from "@generation/living/sceneTest";
import {
  createDivergenceState, createLivingState, LIVING_OP_CAP, LIVING_PREFETCH_WHY,
  type DirectorProposal, type DivergenceReading, type DivergenceState, type LivingRuntimeState,
} from "@generation/living/types";
import { beginRun, type RunGuard, type RunOwnership } from "../runToken";
import type { LivingInputs } from "../livingInputs";
import { candidateCheck, capProposals, isWaiting, now, patchProposal, proposalFrom, proposalJournal, type ProposalBase } from "../livingProposals";
import { choiceFor, choiceShown, dropChoicesAfter, retainChoices, type DirectorCandidate } from "@generation/living/candidates";
import { planDirectorChoice, type ChoiceSources } from "../directorChoice";

export { livingAuthorView } from "../livingAuthorView";

type LivingUnit = typeof import("../livingUnit");
const loadUnit = (): Promise<LivingUnit> => import("../livingUnit");

export const LIVING_JOB_PRIORITY: SchedulerJob["priority"] = 3;

export interface LivingLoaded {
  raw: Record<string, unknown>;
  hash: string;
  storyId: string;
}

export interface LivingCoordinatorDeps {
  getStory: () => NormalizedStory | null;
  getState: () => EngineState | null;
  loaded: () => LivingLoaded | null;
  getLiving: () => LivingRuntimeState | undefined;
  setLiving: (next: LivingRuntimeState) => void;
  setPlayedRaw: (raw: Record<string, unknown>) => void;
  pruneExpansion: (story: NormalizedStory) => number;
  discardUnknownPending: () => ApplyQueueEntry[];
  ensureActive: () => string | null;
  historyFloor: () => number | null;
  enabled: () => boolean;
  branching: () => boolean;
  prefetch: () => boolean;
  authorView: () => boolean;
  sealsOn: () => boolean;
  inputs: () => LivingInputs;
  recentTurns: () => Promise<string[]>;
  chatRows: () => readonly unknown[];
  askDivergence: (story: NormalizedStory, activeId: string) => Promise<DivergenceAnswer | null>;
  saveRecord: (raw: Story) => { ok: true; id: string; title: string } | { ok: false; reason: string };
  storyIdTaken: (id: string) => boolean;
  model: ModelCall;
  ownership: RunOwnership;
  journal: (summary: string, note: string) => void;
  persist: () => Promise<void>;
  notify: () => void;
  sceneIds?: () => SceneIds | null;
  enabledIds?: () => string[];
  sceneDrawn?: (record: SceneTestRecord) => void;
  director?: () => { leads: boolean; candidates?: boolean; judgeCritic?: DirectorJudge };
  choiceSources?: () => ChoiceSources | null;
  paused?: (frontierId: string, proposals: readonly DirectorProposal[]) => boolean;
}

export type LivingDecision = "accepted" | "rejected";

export interface LivingSaveOutcome {
  ok: boolean;
  id?: string;
  title?: string;
  excluded?: number;
  reason?: string;
}

export interface PlacedJob {
  run: RunGuard;
  from: string;
}

export class LivingCoordinator {
  private inFlight = false;

  constructor(private readonly deps: LivingCoordinatorDeps) {}

  private get state(): LivingRuntimeState {
    return this.deps.getLiving() ?? createLivingState();
  }

  private get divergence(): DivergenceState {
    return this.state.divergence ?? createDivergenceState();
  }

  private write(next: LivingRuntimeState) {
    this.deps.setLiving({ ...next, proposals: capProposals(next.proposals) });
  }

  isLiving(): boolean {
    return Boolean(this.deps.getStory()?.living);
  }

  tracks(): boolean {
    return Boolean(this.deps.getLiving()?.authored);
  }

  adopt(mode: "activate" | "hydrate") {
    const loaded = this.deps.loaded();
    const current = this.deps.getLiving();
    if (!loaded) return;
    if (!current?.authored) {
      if (this.isLiving()) this.write({ ...(current ?? createLivingState()), authored: { raw: loaded.raw, hash: loaded.hash } });
      return;
    }
    if (mode !== "hydrate") return;
    const rebuilt = livingRaw(current);
    if (!rebuilt || JSON.stringify(rebuilt) === JSON.stringify(loaded.raw)) return;
    this.deps.journal("living story rebuilt from its history", "the pinned copy did not match the authored story plus the director's operations; the operations win");
    this.deps.setPlayedRaw(rebuilt);
  }

  frontier(): string | null {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    if (!story?.living || !state) return null;
    return findFrontier(story, state.activeCheckpointId)?.frontierId ?? null;
  }

  private waitingNow(): boolean {
    const epoch = graphEpoch(this.state);
    return this.state.proposals.some((proposal) => isWaiting(proposal) && proposal.epoch === epoch);
  }

  private atCap(): boolean {
    return this.state.folded.length + this.state.ops.length >= LIVING_OP_CAP;
  }

  due(): boolean {
    if (!this.deps.enabled() || this.inFlight || !this.isLiving() || !this.state.authored || this.atCap()) return false;
    return Boolean(this.frontier()) && !this.waitingNow() && !this.held(this.frontier());
  }

  private held(frontierId: string | null): boolean {
    return Boolean(frontierId && this.deps.paused?.(frontierId, this.state.proposals));
  }

  schedule(place: (job: SchedulerJob) => unknown): boolean {
    if (!this.due()) return false;
    const placed = beginRun(this.deps.ownership);
    place({ priority: LIVING_JOB_PRIORITY, reason: `living:${this.frontier() ?? "?"}`, run: async () => { if (this.deps.enabled()) await this.propose(null, placed); } });
    return true;
  }

  private autonomy(story: NormalizedStory) {
    return this.deps.authorView() ? livingAutonomy(story) : "auto";
  }

  private async record(outcome: DirectorOutcome | BranchOutcome, base: ProposalBase, run: ReturnType<typeof beginRun>): Promise<DirectorProposal | null> {
    if (!run.stillOwns()) return null;
    if (graphEpoch(this.state) !== base.epoch) {
      this.deps.journal("living director answer discarded", "the story's graph changed while the director wrote; a fresh pass follows");
      return null;
    }
    const proposal = proposalFrom(outcome, base);
    const divergence = base.kind === "branch" && proposal.status !== "failed" ? markBranched(this.divergence, base.frontierId) : this.divergence;
    const lastPass = { boundary: proposal.boundary, frontierId: base.frontierId, at: base.at };
    this.write({ ...this.state, passes: this.state.passes + 1, lastPass, divergence, proposals: [...this.state.proposals, proposal] });
    this.deps.journal(...proposalJournal(proposal, base));
    await this.deps.persist();
    if (run.stillOwns()) this.deps.notify();
    return proposal;
  }

  private baseFor(story: NormalizedStory, state: EngineState, frontierId: string): ProposalBase {
    return { id: `liv_p${this.state.passes + 1}`, epoch: graphEpoch(this.state), frontierId, boundary: state.boundary, messageId: state.lastMessageId, autonomy: this.autonomy(story), at: now() };
  }

  async propose(debugResponse?: string | null, placed?: RunGuard): Promise<DirectorProposal | null> {
    if (placed && !placed.stillOwns()) return null;
    const story = this.deps.getStory();
    const state = this.deps.getState();
    const loaded = this.deps.loaded();
    const frontierId = this.frontier();
    if (!story?.living || !state || !loaded || !frontierId || this.inFlight) return null;
    const run = placed ?? beginRun(this.deps.ownership);
    const base = this.baseFor(story, state, frontierId);
    const { inputs, unknownNames } = this.disclosed(story, state);
    const sceneTest = this.safeScene(this.sceneTest(story, state, frontierId, inputs, unknownNames), inputs, unknownNames);
    const choice = this.choice(story, state, frontierId, inputs, unknownNames, sceneTest);
    this.inFlight = true;
    try {
      const unit = await loadUnit();
      const outcome = await unit.directNext({
        story, raw: loaded.raw, frontierId, state, sealsOn: this.deps.sealsOn(), inputs, model: this.deps.model, sceneTest, choice, ...this.deps.director?.(),
        recent: await this.deps.recentTurns(), enabled: this.deps.enabledIds?.() ?? [],
        signal: run.signal, debugResponse: debugResponse ?? this.deps.model.planted?.("living") ?? null,
      });
      return await this.record(outcome, base, run);
    } finally {
      this.inFlight = false;
    }
  }

  private disclosed(story: NormalizedStory, state: EngineState): { inputs: LivingInputs; unknownNames: string[] } {
    return directorDisclosure(story, state.blackboard.values, this.deps.enabledIds?.() ?? [], this.deps.inputs());
  }

  private safeScene(record: SceneTestRecord | null, inputs: LivingInputs, unknownNames: readonly string[]): SceneTestRecord | null {
    if (!record || sceneTextsSafe(record, unknownNames, inputs.scrub)) return record;
    this.deps.journal("scene signal withheld", `the frozen thread for ${record.frontierId} is no longer safe to show the director; the draw stands and its line is left out`);
    return null;
  }

  private sceneTest(story: NormalizedStory, state: EngineState, frontierId: string, inputs: LivingInputs, unknownNames: readonly string[]): SceneTestRecord | null {
    const frozen = sceneTestFor(this.state.sceneTests, frontierId);
    const ids = this.deps.sceneIds?.();
    if (frozen || !ids || !story.living?.scene_test) return frozen;
    const record = planSceneTest({
      story, ids, frontierId, frontierName: story.checkpointById[frontierId]?.name ?? frontierId, plannedAt: state.boundary, messageId: state.lastMessageId,
      tension: inputs.tension, candidates: focusCandidates({ arcs: inputs.openThreads, unknownNames, resting: inputs.scrub }), prior: this.state.sceneTests ?? [],
    });
    if (!record) return null;
    this.write({ ...this.state, sceneTests: [...(this.state.sceneTests ?? []), record] });
    this.deps.sceneDrawn?.(record);
    return record;
  }

  private choice(story: NormalizedStory, state: EngineState, frontierId: string, inputs: LivingInputs, unknownNames: string[], scene: SceneTestRecord | null): DirectorCandidate | null {
    const ids = this.deps.sceneIds?.();
    const sources = this.deps.director?.().candidates ? this.deps.choiceSources?.() : null;
    if (!ids || !sources) return null;
    const prior = this.state.choices ?? [];
    let record = choiceFor(prior, frontierId);
    if (!record) {
      record = planDirectorChoice({ story, state, frontierId, ids, sources, unknownNames, scrub: inputs.scrub, prior, ...(scene?.focus ? { focus: scene.focus } : {}) });
      this.write({ ...this.state, choices: [...prior, record] });
    }
    const shown = choiceShown(record, unknownNames, inputs.scrub);
    if (record.chosen && !shown) this.deps.journal("director candidate withheld", `${frontierId}: no longer safe to show`);
    return shown;
  }

  async checkDivergence(at: { boundary: number; messageId: number }, place: (job: SchedulerJob) => unknown): Promise<boolean> {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    if (!this.deps.branching() || this.inFlight || !story || !state || this.atCap() || this.waitingNow() || this.held(state.activeCheckpointId)) return false;
    const activeId = state.activeCheckpointId;
    if (followsPlayer(story, activeId) || !(story.outgoingByCheckpoint[activeId] ?? []).length || !branchTarget(story, activeId)) return false;
    const live = hasLiveBranch(story, activeId) ? liveBranch(story, this.state, activeId) : null;
    if (hasLiveBranch(story, activeId) && !live) return false;
    const turn = latestPlayerTurn(this.deps.chatRows());
    if (!turn || divergenceSkip(turn, this.divergence.lastTurn)) return false;
    const run = beginRun(this.deps.ownership);
    const judged = await this.deps.askDivergence(story, activeId);
    if (!run.stillOwns() || this.deps.getState()?.activeCheckpointId !== activeId || !judged || divergenceSkip(turn, this.divergence.lastTurn)) return false;
    const reading: DivergenceReading = { turn: turn.id, none: judged.none, p: judged.p, commits: judged.commits, boundary: at.boundary };
    const branchedFrom = this.divergence.branchedFrom;
    const step = stepDivergence(live ? { ...this.divergence, branchedFrom: branchedFrom.filter((id) => id !== activeId) } : this.divergence, activeId, reading);
    if (live) {
      const outrun = step.diverged && step.reason ? { outrun: { checkpointId: activeId, stubId: live.stubId, reason: `play went past the branch too: ${step.reason}` } } : {};
      this.write({ ...this.state, divergence: { ...step.state, branchedFrom, ...outrun } });
      return false;
    }
    this.write({ ...this.state, divergence: step.state });
    if (!step.diverged || !step.reason) return false;
    const why = step.reason;
    const job: PlacedJob = { run: beginRun(this.deps.ownership), from: activeId };
    place({ priority: LIVING_JOB_PRIORITY, reason: `living:branch:${activeId}`, run: async () => { if (this.deps.branching()) await this.proposeBranch(why, null, false, job); } });
    return true;
  }

  prefetchDue(): boolean {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    if (!this.deps.branching() || !this.deps.prefetch() || this.inFlight || !story || !state || this.atCap() || this.waitingNow() || this.held(state.activeCheckpointId)) return false;
    const activeId = state.activeCheckpointId;
    if (state.boundary < 1 || followsPlayer(story, activeId) || this.divergence.branchedFrom.includes(activeId) || !(story.outgoingByCheckpoint[activeId] ?? []).length) return false;
    return !hasLiveBranch(story, activeId) && Boolean(branchTarget(story, activeId));
  }

  prefetch(place: (job: SchedulerJob) => unknown): boolean {
    if (!this.prefetchDue()) return false;
    const activeId = this.deps.getState()?.activeCheckpointId ?? "?";
    const job: PlacedJob = { run: beginRun(this.deps.ownership), from: activeId };
    const run = async () => { if (this.prefetchDue()) await this.proposeBranch(LIVING_PREFETCH_WHY, null, true, job); };
    place({ priority: LIVING_JOB_PRIORITY, reason: `living:prefetch:${activeId}`, run });
    return true;
  }

  async proposeBranch(why: string, debugResponse?: string | null, prepared = false, job?: PlacedJob): Promise<DirectorProposal | null> {
    if (job && !job.run.stillOwns()) return null;
    const story = this.deps.getStory();
    const state = this.deps.getState();
    const loaded = this.deps.loaded();
    if (!story || !state || !loaded || this.inFlight) return null;
    const sourceId = state.activeCheckpointId;
    if (job && job.from !== sourceId) return null;
    const targetId = branchTarget(story, sourceId);
    if (!targetId || hasLiveBranch(story, sourceId)) return null;
    const run = job?.run ?? beginRun(this.deps.ownership);
    const base: ProposalBase = { ...this.baseFor(story, state, sourceId), kind: "branch", convergeTo: targetId, why, ...(prepared ? { prepared: true } : {}) };
    this.inFlight = true;
    try {
      const unit = await loadUnit();
      const outcome = await unit.branchNext({
        story, raw: loaded.raw, sourceId, targetId, branchId: nextBranchId(story), state, why, ...(prepared ? { prepared: true } : {}),
        recent: await this.deps.recentTurns(), inputs: this.disclosed(story, state).inputs, enabled: this.deps.enabledIds?.() ?? [],
        model: this.deps.model, signal: run.signal, debugResponse: debugResponse ?? this.deps.model.planted?.("living") ?? null, judgeCritic: this.deps.director?.().judgeCritic,
      });
      return await this.record(outcome, base, run);
    } finally {
      this.inFlight = false;
    }
  }

  async decide(id: string, status: LivingDecision, edit?: { name?: string; objective?: string }): Promise<boolean> {
    const proposal = this.state.proposals.find((entry) => entry.id === id);
    if (!proposal || proposal.status !== "proposed") return false;
    const run = beginRun(this.deps.ownership);
    if (proposal.epoch !== graphEpoch(this.state)) {
      this.withdraw("the story changed since this was written");
      await this.deps.persist();
      if (run.stillOwns()) this.deps.notify();
      return false;
    }
    const edited = status === "accepted" && edit && proposal.draft ? this.edited(proposal, edit) : proposal;
    if (!edited) return false;
    this.write(patchProposal(this.state, id, { ...edited, status, reason: status === "rejected" ? "rejected by the author" : edited.reason }));
    this.deps.journal(`living ${proposal.kind === "branch" ? "branch" : "turning point"} ${status}`, proposal.draft?.anchor.name ?? id);
    await this.deps.persist();
    if (run.stillOwns()) this.deps.notify();
    return true;
  }

  private edited(proposal: DirectorProposal, edit: { name?: string; objective?: string }): DirectorProposal | null {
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

  async regenerate(id: string): Promise<DirectorProposal | null> {
    const proposal = this.state.proposals.find((entry) => entry.id === id);
    if (!proposal || !(proposal.status === "proposed" || proposal.status === "failed")) return null;
    const divergence = proposal.kind === "branch" ? unmarkBranched(this.divergence, [proposal.frontierId]) : this.divergence;
    this.write({ ...patchProposal(this.state, id, { status: "rejected", reason: "regenerated" }), divergence });
    return proposal.kind === "branch" ? this.proposeBranch(proposal.why ?? "regenerated by the author", null, proposal.prepared === true) : this.propose();
  }

  private withdraw(reason: string, reset = false) {
    const branches = this.state.proposals.filter(isWaiting).filter((proposal) => proposal.kind === "branch").map((proposal) => proposal.frontierId);
    const divergence = branches.length ? unmarkBranched(this.divergence, branches) : this.divergence;
    this.write({ ...this.state, divergence: reset ? { ...divergence, streak: 0, lastTurn: -1 } : divergence,
      proposals: this.state.proposals.map((proposal) => (isWaiting(proposal) ? { ...proposal, status: "withdrawn", reason } : proposal)) });
  }

  private switchedOff(proposal: DirectorProposal): string | null {
    if (proposal.kind !== "branch") return this.deps.enabled() ? null : "the living director was switched off before it applied";
    if (!this.deps.branching()) return "branching was switched off before it applied";
    return proposal.prepared && !this.deps.prefetch() ? "preparing ahead was switched off before it applied" : null;
  }

  private retireStale(at: { boundary: number; messageId: number }): boolean {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    if (!story || !state || !this.state.authored) return false;
    const due = retirementDue(story, this.state, { activeId: state.activeCheckpointId, boundary: at.boundary, visited: state.visitedPath });
    if (!due) return false;
    this.write(retireBranch(this.state, due, at));
    const raw = livingRaw(this.state);
    if (raw) this.deps.setPlayedRaw(raw);
    this.deps.journal("a branch nobody took was retired", `${due.stubId} from ${due.from}: ${due.why}; a fresh way can be prepared`);
    return true;
  }

  async applyAccepted(at: { boundary: number; messageId: number }): Promise<number> {
    const run = beginRun(this.deps.ownership);
    const retired = this.retireStale(at);
    const story = this.deps.getStory();
    const state = this.deps.getState();
    const loaded = this.deps.loaded();
    const accepted = this.state.proposals.filter((proposal) => proposal.status === "accepted");
    if (!story || !state || !loaded || !accepted.length) {
      if (retired) await this.deps.persist();
      if (retired && run.stillOwns()) this.deps.notify();
      return 0;
    }
    const epoch = graphEpoch(this.state);
    let current: LivingRuntimeState = this.state.authored ? this.state : { ...this.state, authored: { raw: loaded.raw, hash: loaded.hash } };
    const applied: string[] = [];
    const switched: string[] = [];
    let inputs: LivingInputs | null = null;
    for (const proposal of accepted) {
      const off = this.switchedOff(proposal);
      if (off) {
        current = patchProposal(current, proposal.id, { status: "withdrawn", reason: off });
        switched.push(`${proposal.draft?.anchor.name ?? proposal.id}: ${off}`);
        if (proposal.kind === "branch") current = { ...current, divergence: unmarkBranched(current.divergence ?? createDivergenceState(), [proposal.frontierId]) };
        continue;
      }
      const stale = proposal.epoch !== epoch || applied.length > 0;
      const check = stale ? null : checkDirectorOps({
        raw: loaded.raw, story, frontierId: proposal.frontierId, ops: proposal.ops, values: state.blackboard.values, latched: state.blackboard.latched ?? {},
        playerNames: (inputs ??= this.deps.inputs()).playerNames,
        ...(proposal.convergeTo ? { convergeTo: proposal.convergeTo } : {}),
      });
      if (check && proposal.draft) check.issues.push(...guardDraft(proposal.draft, (inputs ??= this.deps.inputs())), ...candidateCheck(current.choices, proposal));
      if (!check || check.issues.length) {
        current = patchProposal(current, proposal.id, { status: "withdrawn", reason: check ? check.issues.join("; ") : "the story moved on before it applied" });
        continue;
      }
      const ops = proposal.ops.map((op, index) => ({ ...op, id: `${proposal.id}:${index}`, boundary: at.boundary, messageId: at.messageId, proposalId: proposal.id }));
      current = patchProposal({ ...current, ops: [...current.ops, ...ops] }, proposal.id, { status: "applied", appliedAt: at });
      applied.push(proposal.draft?.anchor.name ?? proposal.anchorId);
    }
    if (!run.stillOwns()) return 0;
    this.write(current);
    if (applied.length) {
      const raw = livingRaw(current);
      if (raw) this.deps.setPlayedRaw(raw);
      this.deps.journal(`the story grew: ${applied.length} director change(s) applied`, applied.join(", "));
    }
    if (switched.length) this.deps.journal(`living director change(s) withdrawn: ${switched.length}`, switched.join("; "));
    await this.deps.persist();
    if (run.stillOwns()) this.deps.notify();
    return applied.length;
  }

  compact() {
    const floor = this.deps.historyFloor();
    if (floor === null) return;
    const next = this.state.ops.length ? compactOps(this.state, floor) : this.state;
    if (next !== this.state) this.write(next);
    const story = this.deps.getStory();
    const kept = story && this.state.sceneTests?.length ? retainSceneTests(this.state, story, floor) : null;
    if (kept && kept.length !== this.state.sceneTests?.length) this.write({ ...this.state, sceneTests: kept });
    const choices = this.state.choices?.length ? retainChoices(this.state.choices, floor, (id) => id === this.frontier()) : null;
    if (choices && choices.length !== this.state.choices?.length) this.write({ ...this.state, choices });
  }

  restoreAfterRollback(boundary: number, run: RunGuard = beginRun(this.deps.ownership)): number {
    if (!run.stillOwns() || !this.tracks()) return run.stillOwns() && this.deps.getLiving() ? (this.withdraw("a rollback changed the story's future", true), 0) : 0;
    const { state: undone, dropped } = dropOpsAfter(this.state, boundary);
    const droppedBranches = undone.proposals.filter((proposal) => proposal.kind === "branch" && dropped.some((op) => op.proposalId === proposal.id)).map((proposal) => proposal.frontierId);
    const unmarked = { ...withoutOutrun(unmarkBranched(undone.divergence ?? createDivergenceState(), droppedBranches)), streak: 0, lastTurn: -1 };
    const state = reopenRetired({ ...undone, divergence: unmarked }, dropped);
    const sceneTests = state.sceneTests ? { sceneTests: dropSceneTestsAfter(state.sceneTests, boundary) } : {};
    const choices = state.choices ? { choices: dropChoicesAfter(state.choices, boundary) } : {};
    this.write({ ...state, ...sceneTests, ...choices, epochBumps: state.epochBumps + (dropped.length ? 0 : 1) });
    if (!run.stillOwns()) return 0;
    this.withdraw("a rollback changed the story's future");
    if (!dropped.length) return 0;
    const raw = livingRaw(this.state);
    if (!raw || !run.stillOwns()) return 0;
    this.deps.setPlayedRaw(raw);
    const story = this.deps.getStory();
    const pruned = story ? this.deps.pruneExpansion(story) : 0;
    if (pruned) this.deps.setPlayedRaw(raw);
    const discarded = this.deps.discardUnknownPending();
    const lost = this.deps.ensureActive();
    const notes = [
      `${dropped.length} operation(s) after boundary ${boundary} undone`,
      ...(pruned ? [`${pruned} prepared stretch(es) toward them dropped`] : []),
      ...(discarded.length ? [`${discarded.length} pending write(s) for values the graph no longer declares discarded`] : []),
      ...(lost ? [lost] : []),
    ];
    this.deps.journal("living story stepped back", notes.join("; "));
    return dropped.length;
  }

  refold(authored: { raw: Record<string, unknown>; hash: string }): { raw: Record<string, unknown>; story: NormalizedStory } | { broken: string[] } {
    const raw = livingRaw({ ...this.state, authored });
    const parsed = raw ? parseStory(raw) : null;
    if (!raw || !parsed || isValidationErrorList(parsed)) {
      return { broken: parsed && isValidationErrorList(parsed) ? parsed.slice(0, 4).map((error) => `${error.path}: ${error.message}`) : ["no authored copy"] };
    }
    return { raw, story: parsed };
  }

  commitAuthored(authored: { raw: Record<string, unknown>; hash: string }) {
    this.write({ ...this.state, authored, epochBumps: this.state.epochBumps + 1 });
    this.withdraw("the author updated the story");
  }

  private saveRefused(reason: string): LivingSaveOutcome {
    this.deps.journal("Save as story refused", reason);
    this.deps.notify();
    return { ok: false, reason };
  }

  async saveAsStory(options: { includeUnreached: boolean; title?: string }): Promise<LivingSaveOutcome> {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    const loaded = this.deps.loaded();
    if (!story?.living || !state || !loaded) return { ok: false, reason: "this chat is not playing a living story" };
    const run = beginRun(this.deps.ownership);
    const includeUnreached = options.includeUnreached && this.deps.authorView();
    const unit = await loadUnit();
    if (!run.stillOwns()) return { ok: false, reason: "the chat changed before the story was saved" };
    const parsed = parseStory(loaded.raw);
    if (isValidationErrorList(parsed)) return this.saveRefused("the played story does not validate");
    const reached = new Set([...state.visitedPath, state.activeCheckpointId]);
    const title = options.title?.trim() || `${story.title} (played)`;
    const id = unit.livingExportId(loaded.storyId, this.deps.storyIdTaken);
    const projected = unit.projectLivingExport(loaded.raw, parsed, { reached, includeUnreached, id, title, scrub: this.deps.inputs().scrub });
    if (!projected.ok) return this.saveRefused(projected.reason);
    const saved = this.deps.saveRecord(projected.raw);
    if (!saved.ok) return this.saveRefused(saved.reason);
    this.deps.journal(`saved the run as “${saved.title}”`, `${projected.excluded.length} unreached checkpoint(s) left out${includeUnreached ? " (author kept them)" : ""}`);
    this.deps.notify();
    return { ok: true, id: saved.id, title: saved.title, excluded: projected.excluded.length };
  }
}
