import type { EngineState, NormalizedStory } from "@engine/index";
import { EXPANSION_CONTRACT } from "@generation/types";
import { collectExpansionGateSources, insertedCheckpointIds, mergeExpansions, mergeExpansionsRaw } from "@generation/merge";
import { findEncounterCandidate, findStubExpansionCandidate, findStubExpansionCandidates, planEncounterPool, planExpansion } from "@generation/planner";
import { isLivingId, offersEncounters } from "@engine/index";
import { isEncounterPool } from "@generation/paths";
import { heldOnArrival, revalidateExpansion } from "@generation/revalidate";
import type { ExpansionCacheEntry, ExpansionRuntimeState, PlannedExpansionInput, StubExpansionCandidate } from "@generation/types";
import { LOOKAHEAD_PREGEN_P } from "@judge/policy";
import { isSceneStale, type SceneReadRecord } from "@judge/scene";
import type { PlayerHost } from "../hostPorts";
import type { JudgeRuntime } from "../judge";
import { beginRun, type RunGuard, type RunOwnership } from "../runToken";
import { failureClass } from "@extraction/breaker";
import type { ModelAsk } from "@extraction/modelRoute";
import type { ExtraGateSource, ModelCall, Preflight, PreflightConfirm } from "@extraction/index";
import { required } from "@utils/guards";
import { log } from "@utils/log";

type ExpansionUnit = typeof import("../expansionUnit");
const loadUnit = (): Promise<ExpansionUnit> => import("../expansionUnit");

export const LIVING_STUB_ATTEMPTS = 3;
export const POOL_ATTEMPTS = 2;
export const HELD_ATTEMPTS = 3;

export const expansionKey = (
  candidate: Pick<StubExpansionCandidate, "sourceCheckpointId" | "stubId" | "targetAnchorId" | "kind">,
) => (candidate.kind === "encounters" ? `${candidate.stubId}->encounters` : `${candidate.sourceCheckpointId}->${candidate.stubId}->${candidate.targetAnchorId}`);

export interface ExpansionCoordinatorDeps {
  getStory: () => NormalizedStory | null;
  getStoryRaw: () => unknown;
  getState: () => EngineState | null;
  getExpansion: () => ExpansionRuntimeState;
  model: ModelCall;
  getCanon: () => string;
  getFactTexts: () => string[];
  replaceStory: (story: NormalizedStory) => void;
  judge?: () => JudgeRuntime | null;
  getSceneRead?: () => SceneReadRecord | null;
  refusing?: () => boolean;
  setStatus: (status: string) => void;
  persist: () => Promise<void>;
  notify: () => void;
  ownership: RunOwnership;
  hosts: { player: PlayerHost };
}

// Owns extras.expansion: the generated-beat cache, its LLM generation and the staleness
// revalidation that runs at every boundary. Merging hands the rebuilt story back to the manager,
// which owns the engine.
export class ExpansionCoordinator {
  private readonly liveJobs = new Map<string, RunGuard>();

  constructor(private readonly deps: ExpansionCoordinatorDeps) {}

  private hasLiveJob(key: string): boolean {
    return this.liveJobs.get(key)?.stillOwns() ?? false;
  }

  private get entries(): Record<string, ExpansionCacheEntry> {
    return this.deps.getExpansion().entries;
  }

  private versionSum(state: EngineState): number {
    return Object.values(state.blackboard.versions).reduce((sum, version) => sum + version, 0);
  }

  getGateSources(): ExtraGateSource[] {
    return collectExpansionGateSources(this.entries);
  }

  setSchedulerSnapshot(snapshot: unknown) {
    const extended = snapshot as { heavyQueueDepth?: number; heavyInFlight?: boolean; lastHeavyError?: string | null };
    const scheduler = this.deps.getExpansion().scheduler;
    this.deps.getExpansion().scheduler = {
      queueDepth: typeof extended.heavyQueueDepth === "number" ? extended.heavyQueueDepth : scheduler.queueDepth,
      inFlight: Boolean(extended.heavyInFlight),
      lastError: typeof extended.lastHeavyError === "string" ? extended.lastHeavyError : null,
    };
  }

  // Expansions are merged into the played story, so a story that fails to merge must not take the
  // chat down with it — fall back to the authored base and surface the error as status.
  mergedStoryOrBase(raw: unknown, base: NormalizedStory): NormalizedStory {
    try {
      return mergeExpansions(raw, this.entries);
    } catch (error) {
      log.warn("expansion merge failed", error);
      this.deps.setStatus("Expansion merge failed; the story plays its authored graph");
      return base;
    }
  }

  mergedRawOrBase(raw: Record<string, unknown>): Record<string, unknown> {
    try {
      return mergeExpansionsRaw(raw, this.entries) as unknown as Record<string, unknown>;
    } catch (error) {
      log.warn("expansion merge failed", error);
      return raw;
    }
  }

  private rebuildMergedStory() {
    if (!this.deps.getStory()) return;
    this.deps.replaceStory(mergeExpansions(this.deps.getStoryRaw(), this.entries));
  }

  pruneRemovedQualities(story: NormalizedStory): number {
    let pruned = 0;
    Object.entries(this.entries).forEach(([key, entry]) => {
      const basis = Object.fromEntries(Object.entries(entry.basis).filter(([quality]) => story.qualityByKey[quality]));
      if (Object.keys(basis).length === Object.keys(entry.basis).length) return;
      this.entries[key] = { ...entry, basis };
      pruned += 1;
    });
    return pruned;
  }

  // The ACTIVE generated checkpoint is never staled: splicing it out mid-play freezes boundary
  // commits (live finding acceptance run).
  revalidateInserted() {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    if (!story || !state) return;
    let changed = false;
    const values = state.blackboard.values;
    Object.entries(this.entries).forEach(([key, entry]) => {
      if (!["inserted", "validated", "cached", "needs_review"].includes(entry.status)) return;
      if (entry.insertedCheckpointIds.includes(state.activeCheckpointId)) return;
      const verdict = revalidateExpansion(story, entry, values);
      const entered = entry.insertedCheckpointIds.some((id) => state.visitedPath.includes(id));
      const held = verdict.status === "pass" && !entered ? heldOnArrival(story, entry, values) : [];
      if (verdict.status === "pass" && !held.length) return;
      const staledAt = { boundary: state.boundary, from: entry.status, ...(held.length ? { held: true as const } : {}) };
      this.entries[key] = { ...entry, status: "stale", lastError: (held.length ? held : verdict.issues).join("; "), staledAt, updatedAt: new Date().toISOString() };
      changed = true;
    });
    if (changed) this.rebuildMergedStory();
  }

  pruneMissing(story: NormalizedStory): number {
    const missing = Object.entries(this.entries).filter(([, entry]) => [entry.sourceCheckpointId, entry.stubId, entry.targetAnchorId].some((id) => !story.checkpointById[id])
      || (isEncounterPool(entry) && !offersEncounters(story.checkpointById[entry.stubId])));
    missing.forEach(([key]) => { delete this.entries[key]; this.liveJobs.delete(key); });
    return missing.length;
  }

  restoreStaledAfter(boundary: number): number {
    const restored = Object.entries(this.entries).filter(([, entry]) => entry.status === "stale" && entry.staledAt && entry.staledAt.boundary > boundary);
    restored.forEach(([key, { staledAt, ...entry }]) => {
      this.entries[key] = { ...entry, status: staledAt?.from ?? "inserted", lastError: null, updatedAt: new Date().toISOString() };
    });
    if (restored.length) this.rebuildMergedStory();
    return restored.length;
  }

  private emptyEntry(candidate: StubExpansionCandidate, status: ExpansionCacheEntry["status"]): ExpansionCacheEntry {
    const state = required(this.deps.getState(), "engine state");
    return {
      key: expansionKey(candidate),
      kind: candidate.kind ?? "chain",
      status,
      contract: EXPANSION_CONTRACT,
      sourceCheckpointId: candidate.sourceCheckpointId,
      stubId: candidate.stubId,
      targetAnchorId: candidate.targetAnchorId,
      basis: { ...state.blackboard.values },
      blackboardVersionSum: this.versionSum(state),
      beats: [],
      needsReview: false,
      verdicts: [],
      codeCheck: null,
      insertedCheckpointIds: [],
      lastError: null,
      attempts: 0,
      origin: "active",
      updatedAt: new Date().toISOString(),
    };
  }

  scheduleForActive(schedule: (reason: string, run: () => Promise<void>) => void) {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    if (!story || !state) return false;
    const candidate = findStubExpansionCandidate(story, state.activeCheckpointId);
    const queued = candidate ? this.queue(candidate, "active", schedule) : false;
    const pool = findEncounterCandidate(story, state.activeCheckpointId);
    if (pool) this.queue(pool, "active", schedule);
    findStubExpansionCandidates(story, state.activeCheckpointId)
      .filter((branch) => branch.stubId !== candidate?.stubId && isLivingId(branch.stubId))
      .forEach((branch) => this.queue(branch, "active", schedule));
    this.scheduleLookahead(story, schedule);
    return queued;
  }

  // An entry blocks its key, except a look-ahead that went stale or failed: arrival re-queues it
  // (capped by attempts), so a pre-generation can waste a generation but never block the real one.
  // A failed director stub is asked again too: its exit waits on progress only a chain pays.
  private queue(candidate: StubExpansionCandidate, origin: "active" | "lookahead", schedule: (reason: string, run: () => Promise<void>) => void, headingP?: number) {
    const key = expansionKey(candidate);
    const existing = this.entries[key];
    const retryable = origin === "active" && Boolean(existing) && (
      (existing?.origin === "lookahead" && ["stale", "failed"].includes(existing.status) && existing.attempts < 2)
      || (isLivingId(candidate.stubId) && existing?.status === "failed" && existing.attempts < LIVING_STUB_ATTEMPTS)
      || (candidate.kind === "encounters" && existing?.status === "failed" && existing.attempts < POOL_ATTEMPTS)
      || (existing?.status === "stale" && Boolean(existing.staledAt?.held) && existing.attempts < HELD_ATTEMPTS));
    const orphaned = Boolean(existing && ["queued", "generating"].includes(existing.status) && !this.hasLiveJob(key));
    if (existing && !retryable && !orphaned) return false;
    const job = beginRun(this.deps.ownership);
    this.liveJobs.set(key, job);
    this.entries[key] = { ...this.emptyEntry(candidate, "queued"), origin, attempts: existing?.attempts ?? 0, ...(headingP !== undefined ? { headingP } : {}) };
    void this.deps.persist();
    this.deps.notify();
    schedule(`expand:${origin === "lookahead" ? "ahead:" : ""}${candidate.stubId}`, async () => { if (this.liveJobs.get(key) === job) await this.generate(candidate); });
    return true;
  }

  // One stub one hop ahead of where play is heading (look-ahead), one
  // pre-generation in flight at most, never in place of the active candidate.
  private scheduleLookahead(story: NormalizedStory, schedule: (reason: string, run: () => Promise<void>) => void) {
    const scene = this.deps.getSceneRead?.() ?? null;
    // A tracker the judge can no longer confirm must not steer pre-generation either. Its
    // headingTo describes where play was going when it last answered, which may be minutes stale.
    if (!scene || isSceneStale(scene) || !this.deps.judge?.()?.active("expansionLookahead")) return;
    // The player is refusing this checkpoint's exits, and a heading toward one of
    // them is the route they refused. Pre-generating it would narrate them arriving there.
    if (this.deps.refusing?.()) return;
    if (Object.values(this.entries).some((entry) => entry.origin === "lookahead" && (entry.status === "queued" || entry.status === "generating"))) return;
    const ahead = (scene.headingTo ?? []).filter((heading) => heading.hops === 1 && heading.p >= LOOKAHEAD_PREGEN_P).sort((left, right) => right.p - left.p);
    for (const heading of ahead) {
      const candidate = findStubExpansionCandidate(story, heading.id);
      if (candidate && !this.entries[expansionKey(candidate)]) {
        this.queue(candidate, "lookahead", schedule, heading.p);
        return;
      }
    }
  }

  private judgeFor(unit: ExpansionUnit, story: NormalizedStory, input: PlannedExpansionInput) {
    return unit.expansionJudge(this.deps.judge?.() ?? null, story, input, () => this.deps.hosts.player.getPlayerName());
  }

  // `validated` is a chain the critic passed, waiting for the boundary that makes it
  // part of what this chat is playing; `inserted` is that boundary having happened. The state exists
  // because "review states → inserted" hid the gap the review named, and because a chain staled
  // before its boundary can now be dropped without ever having claimed to be played.
  async commitValidated() {
    let changed = false;
    Object.entries(this.entries).forEach(([key, entry]) => {
      if (entry.status !== "validated") return;
      this.entries[key] = { ...entry, status: "inserted", updatedAt: new Date().toISOString() };
      changed = true;
    });
    if (changed) {
      this.rebuildMergedStory();
      await this.deps.persist();
    }
    return changed;
  }

  // An author action for `stale`/`failed` (the review's "manual and undocumented for
  // players" gap). It re-runs the same candidate without waiting for the queue's arrival rule.
  async regenerate(key: string): Promise<boolean> {
    const entry = this.entries[key];
    const story = this.deps.getStory();
    const state = this.deps.getState();
    if (!entry || !story || !state) return false;
    const candidate = isEncounterPool(entry) ? findEncounterCandidate(story, entry.stubId) : findStubExpansionCandidate(story, entry.sourceCheckpointId);
    if (!candidate || candidate.stubId !== entry.stubId) return false;
    await this.generate(candidate, this.deps.model.planted?.("generation") ?? null);
    return true;
  }

  async runNow(debugResponse?: string, confirm?: PreflightConfirm) {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    if (!story || !state) return false;
    const candidate = findStubExpansionCandidate(story, state.activeCheckpointId) ?? findEncounterCandidate(story, state.activeCheckpointId);
    if (!candidate) {
      this.deps.setStatus("No reachable stub from active checkpoint");
      this.deps.notify();
      return false;
    }
    const response = debugResponse ?? this.deps.model.planted?.("generation") ?? null;
    if (confirm && response === null && !(await confirm(await this.preflight(story, state, candidate)))) return false;
    await this.generate(candidate, response);
    return true;
  }

  private plan(story: NormalizedStory, state: EngineState, candidate: StubExpansionCandidate): PlannedExpansionInput {
    return candidate.kind === "encounters"
      ? planEncounterPool(state.blackboard, candidate, this.deps.getCanon(), this.deps.getFactTexts())
      : planExpansion(story, state.blackboard, candidate, this.deps.getCanon(), this.deps.getFactTexts());
  }

  // What an author's "generate now" is about to send: every variant, plus the critic.
  private async preflight(story: NormalizedStory, state: EngineState, candidate: StubExpansionCandidate): Promise<Preflight> {
    const unit = await loadUnit();
    const input = this.plan(story, state, candidate);
    const requests = (candidate.kind === "encounters" ? 1 : this.judgeFor(unit, story, input).variants?.n ?? 1) + 1;
    return { requests, tokens: requests * unit.generationRequestTokens(story, input) };
  }

  async generate(candidate: StubExpansionCandidate, debugResponse?: string | null) {
    const story = this.deps.getStory();
    if (!story) return;
    const key = expansionKey(candidate);
    const baseEntry = this.entries[key] ?? this.emptyEntry(candidate, "generating");
    this.entries[key] = { ...baseEntry, status: "generating", attempts: baseEntry.attempts + 1, updatedAt: new Date().toISOString(), lastError: null };
    this.deps.notify();
    // Matrix. A generation is a model call that can run for minutes, and every
    // write below the await lands in whatever chat is open when it answers. Without this, a chain
    // generated for chat A was filed into chat B's cache and merged into chat B's story — the
    // ownership hole every other async coordinator already closes, and the one this coordinator was
    // the last to have.
    const run = beginRun(this.deps.ownership);
    this.liveJobs.set(key, run);
    const current = () => run.stillOwns() && this.liveJobs.get(key) === run;
    let transport: unknown = null;
    try {
      const state = required(this.deps.getState(), "engine state");
      const input = this.plan(story, state, candidate);
      const unit = await loadUnit();
      const ask: ModelAsk = { role: "authoring", pass: "generation", signal: run.signal, debugResponse: debugResponse ?? null };
      const generated = candidate.kind === "encounters"
        ? await unit.generateReviewedEncounters(story, input, this.deps.model, ask, [this.deps.hosts.player.getPlayerName()])
        : await unit.generateReviewedBeats(story, input, this.deps.model, ask, this.judgeFor(unit, story, input));
      if (!current()) return;
      const content = "encounters" in generated ? { beats: [], encounters: generated.encounters } : { beats: generated.beats };
      const variants = "variants" in generated && generated.variants ? { variants: generated.variants } : {};
      if (generated.issues.length || !generated.codeCheck || !generated.codeCheck.ok) {
        this.entries[key] = { ...this.entries[key], status: "failed", ...content,
            codeCheck: generated.codeCheck,
            lastError: generated.issues.join("; ") || generated.codeCheck?.issues.join("; ") || "Generation failed",
            ...variants, updatedAt: new Date().toISOString() };
      } else {
        this.entries[key] = {
          ...this.entries[key],
          status: generated.needsReview ? "needs_review" : "validated",
          basis: { ...state.blackboard.values },
          blackboardVersionSum: this.versionSum(state),
          ...content,
          needsReview: generated.needsReview,
          verdicts: [generated.verdict],
          codeCheck: generated.codeCheck,
          insertedCheckpointIds: "encounters" in generated ? [] : insertedCheckpointIds({ ...this.entries[key], beats: generated.beats }),
          ...variants,
          lastError: null,
          updatedAt: new Date().toISOString(),
        };
        if (!("encounters" in generated)) this.rebuildMergedStory();
      }
    } catch (error) {
      if (!current()) return;
      this.entries[key] = { ...this.entries[key], status: "failed", lastError: error instanceof Error ? error.message : "Generation failed", updatedAt: new Date().toISOString() };
      if (failureClass(error) === "transport") transport = error;
    } finally {
      if (this.liveJobs.get(key) === run) this.liveJobs.delete(key);
    }
    if (!run.stillOwns()) return;
    await this.deps.persist();
    this.deps.notify();
    if (transport) throw transport;
  }
}
