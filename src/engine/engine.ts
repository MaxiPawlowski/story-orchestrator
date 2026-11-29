import { ApplyQueue, appliedKeys, type ApplyQueueEntry, type QueueDrainResult } from "./applyQueue";
import { Blackboard, type BlackboardSnapshot } from "./blackboard";
import { applyTransitionProgress, progressQualityForAnchor } from "./convergence";
import { gateKeys } from "./gates";
import { GENERATED_CHECKPOINT_PREFIX, type Checkpoint, type CheckpointEffects, type NormalizedStory, type NormalizedTransition, type PrimitiveValue } from "./schema";
import { selectFiring } from "./transitions";
import { applyCardEntry } from "./cardFields";
import { applyQuestResolutions } from "./quests";
import { gameLayer } from "./validate/gameLayer";
import { actPass } from "./socialActs";
import type { EntryValue } from "./placeBackground";
import { rollbackMoved } from "./rollbackDetectors";
import { transitionAudit, type AuditStep } from "./transitionAudit";
import type { TransitionAudit } from "./earlyFire";

export type { DerivedQualityView, EntryView } from "./engineViews";
import type { DerivedQualityView, EntryView } from "./engineViews";

export interface EngineHost {
  now(): number;
  derive?(view: DerivedQualityView): Array<{ q: string; v: PrimitiveValue }>;
  chanceIds?(): { chatId: string; storyId: string } | null;
  offers?(): import("./life/offers").OfferEvidence | undefined;
  enabled?(): readonly string[] | null;
}

export interface BoundaryContext {
  lastMessageId: number;
  chatLength: number;
  lastPlayerMessageId?: number;
}

export interface EngineState {
  blackboard: BlackboardSnapshot;
  activeCheckpointId: string;
  visitedAnchors: string[];
  visitedPath: string[];
  boundary: number;
  checkpointStartedBoundary: number;
  checkpointStartedAt: number;
  checkpointStartedMessageId: number;
  lastMessageId: number;
  chatLength: number;
  stagedFrom?: number;
}

export interface BoundaryResult {
  boundary: number;
  queue: QueueDrainResult;
  fired: NormalizedTransition | null;
  effects: CheckpointEffects | null;
  activeCheckpointId: string;
  context: BoundaryContext;
  previousLastMessageId: number;
}

export interface BoundaryLogEntry {
  at: number;
  boundary: number;
  before: EngineState;
  after: EngineState;
  fired: NormalizedTransition | null;
  source: "gate" | "manual";
  context: BoundaryContext;
  queue: QueueDrainResult;
  evaluated: Record<string, PrimitiveValue> | null;
  audit?: TransitionAudit;
}

// The oldest point a rollback can reach, and everything that gets there. Persisted with the state:
// without it a reload cannot honour an edit to a message the run has already passed, and
// without a floor a rollback past the retained window would silently do nothing.
//
// `base` is the state AT `from` — the floor itself, restorable. The log alone is not enough: its
// oldest entry describes a transition FROM a state nothing retains, so after a reload an edit to
// the chat's own first message had nothing to roll back to and reported the history as gone while
// the run was one boundary old (found live).
export interface EngineHistory {
  from: { boundary: number; messageId: number };
  base: EngineState;
  log: BoundaryLogEntry[];
}

// Contract: a caller can tell "nothing to undo" from "the history is gone", and the second
// carries the floor so a recovery notice can name it.
export type RollbackOutcome =
  | { ok: true; result: "applied" | "noop" }
  | { ok: false; reason: "history-unavailable"; oldest: { boundary: number; messageId: number } };

export const ROLLBACK_HORIZON = 200;

export const BOUNDARY_STEPS = ["drain", "counters", "derive", "quests", "latch", "select", "entry", "latch-after-entry"] as const;

const DEFAULT_HOST: EngineHost = { now: () => Date.now() };

export const validStagedFrom = (value: unknown, pathLength: number): number | undefined =>
  (Number.isInteger(value) && (value as number) > 0 && (value as number) < pathLength ? value as number : undefined);

export const keptStagedFrom = (state: EngineState, keep: (ids: string[]) => string[]): { stagedFrom?: number } => {
  const from = validStagedFrom(state.stagedFrom, state.visitedPath.length);
  const kept = from === undefined ? undefined : validStagedFrom(keep(state.visitedPath.slice(0, from)).length, keep(state.visitedPath).length);
  return { stagedFrom: kept };
};

// A story edit can take away the checkpoint a chat was parked at (a generated chain that no longer
// merges). The chat resumes at the newest checkpoint of its trail that the graph still has.
export function repairActiveCheckpoint(state: EngineState, story: NormalizedStory): { state: EngineState; detail: string | null } {
  if (story.checkpointById[state.activeCheckpointId]) return { state, detail: null };
  const trail = [...[...state.visitedPath].reverse(), ...[...state.visitedAnchors].reverse()];
  const fallback = trail.find((id) => story.checkpointById[id]) ?? story.startCheckpointId;
  const keep = (ids: string[]) => ids.filter((id) => story.checkpointById[id]);
  return {
    state: { ...state, activeCheckpointId: fallback, visitedAnchors: keep(state.visitedAnchors), visitedPath: keep(state.visitedPath), ...keptStagedFrom(state, keep) },
    detail: `the saved checkpoint ${state.activeCheckpointId} is not in this story's graph; resumed at ${fallback}`,
  };
}

export class StoryEngine {
  private story: NormalizedStory | null = null;
  private blackboard: Blackboard | null = null;
  private queue = new ApplyQueue();
  private activeCheckpointId = "";
  private visitedAnchors: string[] = [];
  private visitedPath: string[] = [];
  private stagedFrom: number | undefined = undefined;
  private boundary = 0;
  private checkpointStartedBoundary = 0;
  private checkpointStartedAt = 0;
  private checkpointStartedMessageId = -1;
  private lastMessageId = -1;
  private chatLength = 0;
  private readonly snapshots = new Map<number, EngineState>();
  private readonly boundaryLog: BoundaryLogEntry[] = [];
  private readonly advanceCallbacks = new Set<(transition: NormalizedTransition) => void>();
  private questSwitch: () => boolean = () => true;
  private agendaSwitch: () => boolean = () => true;
  private pressureSwitch: () => boolean = () => true;
  constructor(private readonly host: EngineHost = DEFAULT_HOST) {}
  useQuestSwitch(read: () => boolean): void { this.questSwitch = read; }
  useAgendaSwitch(read: () => boolean): void { this.agendaSwitch = read; }
  usePressureSwitch(read: () => boolean): void { this.pressureSwitch = read; }
  hydrateRepair: string | null = null;

  loadStory(normalized: NormalizedStory, seed: Readonly<Record<string, PrimitiveValue>> = {}): void {
    this.story = normalized;
    this.hydrateRepair = null;
    this.blackboard = new Blackboard(normalized);
    for (const [q, v] of Object.entries(seed)) this.blackboard.applyDelta({ q, v });
    this.queue = new ApplyQueue();
    this.activeCheckpointId = normalized.startCheckpointId;
    this.visitedAnchors = normalized.checkpointById[this.activeCheckpointId]?.type === "anchor" ? [this.activeCheckpointId] : [];
    this.visitedPath = [this.activeCheckpointId];
    this.stagedFrom = undefined;
    this.boundary = 0;
    this.checkpointStartedBoundary = 0;
    this.checkpointStartedAt = this.host.now();
    this.checkpointStartedMessageId = -1;
    this.lastMessageId = -1;
    this.chatLength = 0;
    this.snapshots.clear();
    this.boundaryLog.length = 0;
    applyCardEntry(normalized, this.activeCheckpointId, this.blackboard, 0);
    this.recordSnapshot();
  }

  hydrate(saved: EngineState, history: EngineHistory | null = null): void {
    const repaired = repairActiveCheckpoint(saved, this.requireStory());
    const state = repaired.state;
    this.hydrateRepair = repaired.detail;
    this.blackboard = new Blackboard(this.requireStory(), state.blackboard);
    this.queue = new ApplyQueue();
    this.restoreStateFields(state);
    this.hydrateHistory(history);
  }

  // What a reload needs to still recognise an edit to a message the run has already passed. The
  // log carries a complete state per boundary, so restoring one is exact rather than replayed, and
  // the base is the state the oldest of them started from.
  serializeHistory(): EngineHistory {
    const oldest = this.boundaryLog[0];
    const base = oldest ? oldest.before : this.serialize();
    return { from: { boundary: base.boundary, messageId: base.lastMessageId }, base, log: this.boundaryLog.map((entry) => ({ ...entry })) };
  }

  hydrateHistory(history: EngineHistory | null): void {
    this.boundaryLog.length = 0;
    this.snapshots.clear();
    if (!history) {
      // swapStory hydrates without a history: this chat can only roll back from now on.
      this.recordSnapshot();
      return;
    }
    this.snapshots.set(history.base.boundary, history.base);
    history.log.forEach((entry) => this.boundaryLog.push({ ...entry }));
    this.boundaryLog.forEach((entry) => this.snapshots.set(entry.boundary, entry.after));
    this.recordSnapshot();
  }

  historyFrom(): { boundary: number; messageId: number } {
    // The floor is the oldest snapshot the log does not itself describe — the base. Everything the
    // log covers IS reachable, so naming the base is naming the oldest state a rollback can restore.
    const logged = new Set(this.boundaryLog.map((entry) => entry.boundary));
    const baseBoundary = [...this.snapshots.keys()].filter((key) => !logged.has(key)).sort((left, right) => left - right)[0];
    const base = baseBoundary === undefined ? undefined : this.snapshots.get(baseBoundary);
    if (base) return { boundary: base.boundary, messageId: base.lastMessageId };
    const oldest = this.boundaryLog[0];
    return oldest ? { boundary: oldest.boundary, messageId: oldest.after.lastMessageId } : { boundary: this.boundary, messageId: this.lastMessageId };
  }

  // A merged or staled expansion changes the graph under a live run. Reloading and
  // hydrating dropped the pending writes (a staled chain at the start of a boundary threw away the
  // write that boundary was committing) and the boundary history rollback needs.
  replaceGraph(normalized: NormalizedStory): void {
    const state = this.serialize();
    const history = this.serializeHistory();
    const pending = this.queue.flush();
    this.loadStory(normalized);
    this.hydrate(state, history);
    pending.forEach((write) => this.queue.enqueue(write));
  }

  ensureActiveCheckpoint(): string | null {
    const story = this.requireStory();
    if (story.checkpointById[this.activeCheckpointId]) return null;
    this.replaceGraph(story);
    return this.hydrateRepair;
  }

  getBoundary(): number {
    return this.boundary;
  }

  checkpointEntryValue(key: string): EntryValue {
    const entry = this.snapshots.get(this.checkpointStartedBoundary);
    return entry ? { known: true, value: entry.blackboard.values[key] } : { known: false };
  }

  serialize(): EngineState {
    return {
      blackboard: this.requireBlackboard().snapshot(),
      activeCheckpointId: this.activeCheckpointId,
      visitedAnchors: [...this.visitedAnchors],
      visitedPath: [...this.visitedPath],
      ...(this.stagedFrom === undefined ? {} : { stagedFrom: this.stagedFrom }),
      boundary: this.boundary,
      checkpointStartedBoundary: this.checkpointStartedBoundary,
      checkpointStartedAt: this.checkpointStartedAt,
      checkpointStartedMessageId: this.checkpointStartedMessageId,
      lastMessageId: this.lastMessageId,
      chatLength: this.chatLength,
    };
  }

  enqueue(write: ApplyQueueEntry): void {
    this.queue.enqueue(write);
  }

  commitBoundary(context: BoundaryContext = this.currentContext()): BoundaryResult {
    const story = this.requireStory();
    const blackboard = this.requireBlackboard();
    const before = this.serialize();
    const normalizedContext = this.normalizeContext(context);
    this.lastMessageId = normalizedContext.lastMessageId;
    this.chatLength = normalizedContext.chatLength;
    blackboard.setWriteBoundary(this.boundary + 1, normalizedContext.lastMessageId);
    const queue = actPass(story, this.queue.drainAtBoundary(blackboard), this.boundary + 1, blackboard);
    this.refreshMechanicalQualities(appliedKeys(queue, normalizedContext.lastMessageId), this.boundary + 1, before.lastMessageId);
    this.latchPass(this.boundary + 1, "first");

    const outgoing = story.outgoingByCheckpoint[this.activeCheckpointId] ?? [];
    const evaluated = blackboard.snapshot().values;
    const fired = this.awaitsPlayer(normalizedContext) ? null : selectFiring(outgoing, blackboard);
    const audit = fired ? transitionAudit({ story, fired, boundary: this.boundary + 1, checkpointStartedBoundary: before.checkpointStartedBoundary,
      steps: this.auditSteps(before, evaluated, queue) }) : null;
    let effects: CheckpointEffects | null = null;

    if (fired) {
      applyTransitionProgress(blackboard, fired);
      this.activeCheckpointId = fired.to;
      this.checkpointStartedBoundary = this.boundary + 1;
      this.checkpointStartedAt = this.host.now();
      this.checkpointStartedMessageId = normalizedContext.lastMessageId;
      const checkpoint = story.checkpointById[fired.to];
      if (checkpoint?.type === "anchor") this.visitedAnchors.push(fired.to);
      this.visitedPath.push(fired.to);
      effects = checkpoint?.effects ?? null;
      applyCardEntry(story, this.activeCheckpointId, blackboard, this.boundary + 1);
      this.entryPass(this.boundary + 1, normalizedContext.lastMessageId);
      this.latchPass(this.boundary + 1, "after-entry");
      this.advanceCallbacks.forEach((callback) => callback(fired));
    }

    this.boundary += 1;
    const after = this.serialize();
    this.boundaryLog.push({ at: this.host.now(), boundary: this.boundary, before, after, fired, source: "gate", context: normalizedContext, queue, evaluated, ...(audit ? { audit } : {}) });
    if (this.boundaryLog.length > 200) this.boundaryLog.shift();
    this.recordSnapshot();

    return { boundary: this.boundary, queue, fired, effects, activeCheckpointId: this.activeCheckpointId, context: normalizedContext, previousLastMessageId: before.lastMessageId };
  }

  // Three outcomes, and a caller can tell them apart. `noop` means the run is already at or
  // before that point; `unavailable` means the history that would get there is gone, which the
  // caller must report rather than treat as "nothing changed".
  rollbackTo(boundary: number): RollbackOutcome {
    if (boundary >= this.boundary) return { ok: true, result: "noop" };
    const snapshotBoundary = [...this.snapshots.keys()].filter((candidate) => candidate <= boundary).sort((a, b) => b - a)[0];
    if (snapshotBoundary === undefined) return { ok: false, reason: "history-unavailable", oldest: this.historyFrom() };
    const snapshot = this.snapshots.get(snapshotBoundary);
    if (!snapshot) return { ok: false, reason: "history-unavailable", oldest: this.historyFrom() };
    this.blackboard = new Blackboard(this.requireStory(), snapshot.blackboard);
    this.queue.flush();
    this.restoreStateFields(snapshot);
    [...this.snapshots.keys()].forEach((key) => {
      if (key > snapshotBoundary) this.snapshots.delete(key);
    });
    for (let index = this.boundaryLog.length - 1; index >= 0; index -= 1) {
      if (this.boundaryLog[index].boundary > snapshotBoundary) this.boundaryLog.splice(index, 1);
    }
    return { ok: true, result: "applied" };
  }

  activateCheckpoint(id: string, context: BoundaryContext = this.currentContext()): BoundaryResult {
    const story = this.requireStory();
    const checkpoint = story.checkpointById[id];
    if (!checkpoint) throw new Error(`Unknown checkpoint '${id}'`);
    const before = this.serialize();
    const normalizedContext = this.normalizeContext(context);
    this.lastMessageId = normalizedContext.lastMessageId;
    this.chatLength = normalizedContext.chatLength;
    this.requireBlackboard().setWriteBoundary(this.boundary + 1, normalizedContext.lastMessageId);
    const queue = this.queue.drainAtBoundary(this.requireBlackboard());
    this.activeCheckpointId = id;
    this.checkpointStartedBoundary = this.boundary + 1;
    this.checkpointStartedAt = this.host.now();
    this.checkpointStartedMessageId = normalizedContext.lastMessageId;
    if (checkpoint.type === "anchor") this.visitedAnchors.push(id);
    this.visitedPath.push(id);
    this.stagedFrom = this.visitedPath.length - 1;
    applyCardEntry(story, id, this.requireBlackboard(), this.boundary + 1);
    this.entryPass(this.boundary + 1, normalizedContext.lastMessageId);
    this.latchPass(this.boundary + 1, "first");
    this.boundary += 1;
    const after = this.serialize();
    this.boundaryLog.push({ at: this.host.now(), boundary: this.boundary, before, after, fired: null, source: "manual", context: normalizedContext, queue, evaluated: null });
    if (this.boundaryLog.length > 200) this.boundaryLog.shift();
    this.recordSnapshot();
    return { boundary: this.boundary, queue, fired: null, effects: checkpoint.effects ?? null, activeCheckpointId: this.activeCheckpointId,
      context: normalizedContext, previousLastMessageId: before.lastMessageId };
  }

  // `null` is not "boundary 0": it is "the state before this message is no longer retained", which
  // only the caller can turn into the honest outcome.
  boundaryBeforeMessage(messageId: number): number | null {
    const normalized = Math.max(0, Math.floor(messageId));
    const candidate = [...this.snapshots.values()]
      .filter((snapshot) => snapshot.lastMessageId < normalized)
      .sort((left, right) => right.boundary - left.boundary)[0];
    if (candidate) return candidate.boundary;
    return this.oldestRetainedBoundary() > 0 ? null : 0;
  }

  private oldestRetainedBoundary(): number {
    const oldestSnapshot = [...this.snapshots.keys()].sort((left, right) => left - right)[0];
    const oldestLogged = this.boundaryLog[0]?.boundary;
    return Math.min(oldestSnapshot ?? Number.POSITIVE_INFINITY, oldestLogged ?? Number.POSITIVE_INFINITY);
  }

  // A delete with nothing to undo still takes the chat's end from under the cursor.
  // Left at the old end, the next boundary scanned from past the new messages and every window
  // started after them (lastMessageId 7 over a chat of 1).
  // A queued write read the chat as it was. A mutation at or before the end of its read window changed
  // what it read, and a rollback that restores nothing never reaches `rollbackTo`'s flush.
  discardPendingUnknown(): ApplyQueueEntry[] {
    const story = this.requireStory();
    return this.queue.discardUnknown((key) => Boolean(story.qualityByKey[key]));
  }

  discardPendingFrom(messageId: number): ApplyQueueEntry[] {
    return Number.isFinite(messageId) ? this.queue.discardReadingFrom(messageId) : [];
  }

  clampToChat(chatLength: number): boolean {
    const last = Math.max(-1, Math.floor(chatLength) - 1);
    if (!Number.isFinite(last) || this.lastMessageId <= last) return false;
    this.lastMessageId = last;
    this.chatLength = last + 1;
    this.checkpointStartedMessageId = Math.min(this.checkpointStartedMessageId, last);
    return true;
  }

  shouldRollbackFromMessage(messageId: number): boolean {
    const normalized = Math.max(0, Math.floor(messageId));
    return this.boundaryLog.some((entry) => {
      if (entry.context.lastMessageId < normalized) return false;
      if (entry.fired) return true;
      if (rollbackMoved(this.story, entry.before.blackboard.values, entry.after.blackboard.values)) return true;
      return entry.queue.applied.some((applied) => applied.turnRange && applied.turnRange.to >= normalized);
    });
  }

  // The most recent gate-fired advance INTO the checkpoint this run is standing on. Recovery walks
  // these backwards, so a repeated step-back from cp3 reaches cp2 and then cp1.
  lastFiredTransition(): { transition: NormalizedTransition; entry: BoundaryLogEntry } | null {
    for (let index = this.boundaryLog.length - 1; index >= 0; index -= 1) {
      const entry = this.boundaryLog[index];
      if (entry.fired && entry.fired.to === this.activeCheckpointId) return { transition: entry.fired, entry };
    }
    return null;
  }

  // Undo the transition that put the run where it stands, without touching the boundary count or the
  // messages: the turns happened, the story moved too early. Restores the checkpoint, its path and
  // the progress the transition itself added, and names the gate keys a caller should reset so the
  // same gate cannot fire again on the next boundary.
  stepBackFiredTransition(): { ok: true; from: string; to: string; keys: string[] } | { ok: false; reason: string } {
    const found = this.lastFiredTransition();
    if (!found) return { ok: false, reason: "no gate transition has moved this chat" };
    const { transition, entry } = found;
    const before = entry.before;
    this.activeCheckpointId = before.activeCheckpointId;
    this.visitedAnchors = [...before.visitedAnchors];
    this.visitedPath = [...before.visitedPath];
    this.stagedFrom = validStagedFrom(before.stagedFrom, before.visitedPath.length);
    this.checkpointStartedBoundary = before.checkpointStartedBoundary;
    this.checkpointStartedAt = before.checkpointStartedAt;
    this.checkpointStartedMessageId = before.checkpointStartedMessageId;
    const progress = transition.effects?.progress;
    if (progress) this.requireBlackboard().override(progressQualityForAnchor(progress.anchor), before.blackboard.values[progressQualityForAnchor(progress.anchor)]);
    return { ok: true, from: transition.to, to: before.activeCheckpointId, keys: gateKeys(transition.gate) };
  }

  // Author recovery only: drop a latched value (or leave it if it was never set) so extraction asks
  // for it again and a one-way gate stops holding.
  resetQuality(key: string): boolean {
    const blackboard = this.requireBlackboard();
    const existed = blackboard.get(key) !== undefined || blackboard.snapshot().latched[key] === true;
    blackboard.override(key, undefined);
    return existed;
  }

  get activeCheckpoint(): Checkpoint | undefined {
    const story = this.requireStory();
    return story.checkpointById[this.activeCheckpointId];
  }

  // Every checkpoint this run entered, in order, ending at the active one.
  get checkpointPath(): string[] {
    return [...this.visitedPath];
  }

  get stateLog(): BoundaryLogEntry[] {
    return [...this.boundaryLog];
  }

  get currentBoundary(): number {
    return this.boundary;
  }

  get pendingWrites(): ApplyQueueEntry[] {
    return this.queue.peek();
  }

  pendingTransition(): NormalizedTransition | null {
    if (!this.story || !this.blackboard || !this.queue.size) return null;
    const preview = new Blackboard(this.story, this.blackboard.snapshot());
    const queue = new ApplyQueue();
    this.queue.peek().forEach((entry) => queue.enqueue(entry));
    queue.drainAtBoundary(preview);
    return selectFiring(this.story.outgoingByCheckpoint[this.activeCheckpointId] ?? [], preview);
  }

  onAdvance(callback: (transition: NormalizedTransition) => void): () => void {
    this.advanceCallbacks.add(callback);
    return () => this.advanceCallbacks.delete(callback);
  }

  private refreshMechanicalQualities(applied: DerivedQualityView["applied"], boundary: number, windowFrom: number): void {
    const story = this.requireStory();
    const blackboard = this.requireBlackboard();
    if (story.qualityByKey.message_count?.source === "code") {
      blackboard.applyDelta({ q: "message_count", v: this.chatLength, source: "code" });
    }
    if (story.qualityByKey.messages_in_checkpoint?.source === "code") {
      blackboard.applyDelta({ q: "messages_in_checkpoint", v: this.boundary - this.checkpointStartedBoundary + 1, source: "code" });
    }
    if (story.qualityByKey.elapsed?.source === "code") {
      blackboard.applyDelta({ q: "elapsed", v: Math.max(0, Math.floor((this.host.now() - this.checkpointStartedAt) / 1000)), source: "code" });
    }
    const view = {
      boundary: this.boundary, activeCheckpointId: this.activeCheckpointId, checkpointStartedBoundary: this.checkpointStartedBoundary,
      checkpointStartedMessageId: this.checkpointStartedMessageId, lastMessageId: this.lastMessageId, windowFrom, values: blackboard.entries(),
      versions: blackboard.snapshot().versions, applied, offers: this.host.offers?.(), agendas: this.agendaSwitch(),
    };
    for (const delta of this.host.derive?.(view) ?? []) blackboard.applyDelta({ q: delta.q, v: delta.v, source: "code" });
    applyQuestResolutions(story, blackboard, boundary, this.questSwitch());
  }

  private entryPass(boundary: number, lastMessageId: number): void {
    const writers = gameLayer()?.entryWriters;
    if (!writers?.length) return;
    const story = this.requireStory();
    const blackboard = this.requireBlackboard();
    const view: EntryView = { boundary, lastMessageId, activeCheckpointId: this.activeCheckpointId, values: blackboard.entries() };
    for (const writer of writers) for (const delta of writer(story, view)) blackboard.applyDelta({ q: delta.q, v: delta.v, source: "code" });
  }

  private latchPass(boundary: number, phase: "first" | "after-entry"): void {
    const writers = gameLayer()?.latchWriters;
    if (!writers?.length) return;
    const story = this.requireStory();
    const blackboard = this.requireBlackboard();
    const [chance, enabled] = [this.host.chanceIds?.() ?? undefined, this.host.enabled?.() ?? undefined];
    const view = { boundary, phase, pressures: this.pressureSwitch(), values: blackboard.entries(), visitedPath: this.visitedPath, activeCheckpointId: this.activeCheckpointId,
      agendas: this.agendaSwitch(), ...(chance ? { chance } : {}), ...(enabled ? { enabled } : {}) };
    for (const writer of writers) for (const delta of writer(story, view)) blackboard.applyDelta({ q: delta.q, v: delta.v, source: "code" });
  }

  private auditSteps(before: EngineState, evaluated: Record<string, PrimitiveValue>, queue: QueueDrainResult): AuditStep[] {
    const logged = this.boundaryLog.map((entry) => ({ boundary: entry.boundary, before: entry.before.blackboard.values, after: entry.after.blackboard.values, queue: entry.queue }));
    return [...logged, { boundary: this.boundary + 1, before: before.blackboard.values, after: evaluated, queue }];
  }

  private recordSnapshot(): void {
    this.snapshots.set(this.boundary, this.serialize());
    if (this.snapshots.size > 200) {
      const oldest = [...this.snapshots.keys()].sort((a, b) => a - b)[0];
      this.snapshots.delete(oldest);
    }
  }

  private currentContext(): BoundaryContext {
    return { lastMessageId: this.lastMessageId, chatLength: this.chatLength };
  }

  private restoreStateFields(state: EngineState): void {
    this.activeCheckpointId = state.activeCheckpointId;
    this.visitedAnchors = [...state.visitedAnchors];
    this.visitedPath = [...state.visitedPath];
    this.stagedFrom = validStagedFrom(state.stagedFrom, state.visitedPath.length);
    this.boundary = state.boundary;
    this.checkpointStartedBoundary = state.checkpointStartedBoundary;
    this.checkpointStartedAt = state.checkpointStartedAt;
    this.checkpointStartedMessageId = state.checkpointStartedMessageId;
    this.lastMessageId = state.lastMessageId;
    this.chatLength = state.chatLength;
  }

  private normalizeContext(context: BoundaryContext): BoundaryContext {
    const chatLength = Math.max(0, Math.floor(Number.isFinite(context.chatLength) ? context.chatLength : this.chatLength));
    const lastMessageId = Math.max(-1, Math.floor(Number.isFinite(context.lastMessageId) ? context.lastMessageId : chatLength - 1));
    const player = context.lastPlayerMessageId;
    return typeof player === "number" && Number.isFinite(player) ? { lastMessageId, chatLength, lastPlayerMessageId: Math.floor(player) } : { lastMessageId, chatLength };
  }

  private awaitsPlayer(context: BoundaryContext): boolean {
    const player = context.lastPlayerMessageId;
    return this.activeCheckpointId.startsWith(GENERATED_CHECKPOINT_PREFIX) && typeof player === "number" && player <= this.checkpointStartedMessageId;
  }

  private requireStory(): NormalizedStory {
    if (!this.story) throw new Error("StoryEngine has no loaded story");
    return this.story;
  }

  private requireBlackboard(): Blackboard {
    if (!this.blackboard) throw new Error("StoryEngine has no blackboard");
    return this.blackboard;
  }
}
