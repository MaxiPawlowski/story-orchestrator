import {
  DECISIVE_ACT_LINE, TENSION_CURRENT_KEY, agencyForCheckpoint, decisiveActFor, guidanceForMember, objectiveLineApplies, offersEncounters, openPhase, openStretch, pullStage, stretchDestination,
  type ArcTemplate, type BoundaryLogEntry, type BoundaryResult,
  type Checkpoint, type EngineState, type NormalizedStory, type TensionLevel,
} from "@engine/index";
import type { ParsedDelta } from "@extraction/index";
import { holdTarget, type NearExit } from "@engine/lookahead";
import {
  OPENING_LINE, asksPlayerDirection, composeGuidanceBlock, holdThresholdLine,
  encounterOfferLine, leadLengthLine, getSteeringHint, pullLine, quietRead, stuckLine, stuckRead, tensionEvidenceFresh, updateEma,
  type EncounterOffer,
} from "@pacing/index";
import { relaxActive } from "@pacing/arc";
import {
  AFTERMATH_LINE, holdsPush, pressureLine, readEngagement, recordEngagement, rollbackEngagement, stuckInfoLine, type EngagementReading,
} from "@pacing/engagement";
import { playerTurnsOf, type EngagementSignals } from "../engagementSignals";
import { PACING_HINT_DEPTH, PACING_HINT_EXTENSION_KEY } from "@constants/defaults";
import { INJECTION_REGISTRY } from "@constants/injectionRegistry";
import { withoutCarriedClauses } from "../promptDedupe";
import { trialsKit } from "../trialsPort";

const GUIDANCE = INJECTION_REGISTRY.checkpointGuidance;
import { computeExpectedTension } from "../snapshot";
import { appendTensionHistory, defaultTension } from "../tensionState";
import type { ChatHost, PromptHost } from "../hostPorts";
import { playerTurnIds } from "../agencyRecovery";
import { discoveryLine, discoveryOffer } from "@pacing/discovery";
import { playerTurnsInCheckpoint } from "../stretchTurns";
import type { PacingSettings, TensionRuntimeState } from "../types";

const TENSION_LEVEL_LIMIT = 50;

interface OneShotDirection { rosterId: string; name: string; text: string; scope: "call" | "draft" }

export interface PacingCoordinatorDeps {
  getStory: () => NormalizedStory | null;
  getState: () => EngineState | null;
  getStateLog: () => BoundaryLogEntry[];
  getEncounters?: (stretchId: string) => EncounterOffer[];
  getTensionTarget: () => string | undefined;
  getTension: () => TensionRuntimeState;
  setTension: (next: TensionRuntimeState) => void;
  getPacing: () => PacingSettings;
  placeAway?: () => string | null;
  hosts: { prompt: PromptHost; chat?: Pick<ChatHost, "chatRows"> };
  ended?: () => boolean;
  onHoldChange?: () => void;
  leadLength?: () => { rosterId: string; name: string; words: number; settle?: boolean } | null;
  pathArc?: () => boolean;
  stuckLadder?: () => boolean;
  holdStepDown?: () => boolean;
  leadSafe?: (text: string) => boolean;
  holdThreshold?: () => boolean;
  decisiveAct?: () => boolean;
  discoveries?: () => boolean;
  nearExits?: () => readonly NearExit[];
  engagement?: () => boolean;
  engagementSignals?: () => EngagementSignals | null;
}

// Tension is written twice: optimistically while extractor deltas are queued (so the smoothed
// value the model sees is the one it will commit), then authoritatively from the applied queue at
// the boundary. Everything between those two writes lives here.
export class PacingCoordinator {
  private pending: TensionRuntimeState | null = null;
  private sampled: { to: number; before: number | null } | null = null;
  private drafted: string | null = null;
  private withheld = false;
  private discovering = false;
  private direction: OneShotDirection | null = null;
  private asking: OneShotDirection | null = null;
  private answered: OneShotDirection | null = null;
  private readings: EngagementReading[] = [];

  constructor(private readonly deps: PacingCoordinatorDeps) {}

  clearPending() {
    this.pending = null;
  }

  reset() {
    this.pending = null;
    this.sampled = null;
    this.direction = null;
    this.asking = null;
    this.readings = [];
  }

  applyExtractorTension(acceptedDeltas: ParsedDelta[], windowTo: number): { accepted: ParsedDelta[]; levels: TensionLevel[] } {
    const levels: TensionLevel[] = [];
    const accepted = acceptedDeltas.filter((entry) => {
      if (entry.delta.q !== TENSION_CURRENT_KEY || !entry.rawLevel) return true;
      if (!tensionEvidenceFresh(entry.messageId, windowTo) || (this.sampled && windowTo < this.sampled.to)) return false;
      const base = this.pending ?? this.deps.getTension();
      const before = this.sampled?.to === windowTo ? this.sampled.before : base.smoothed;
      this.sampled = { to: windowTo, before };
      const smoothed = updateEma(before, entry.delta.v as number, this.deps.getPacing().alpha);
      this.pending = { ...base, levels: [...base.levels, entry.rawLevel].slice(-TENSION_LEVEL_LIMIT), smoothed };
      levels.push(entry.rawLevel);
      entry.delta.v = smoothed;
      return true;
    });
    return { accepted, levels };
  }

  applyCommitted(result: BoundaryResult) {
    result.queue.applied.forEach((entry) => {
      const levels = entry.tensionLevels ?? [];
      let levelIndex = 0;
      entry.deltas.forEach((delta) => {
        if (delta.q !== TENSION_CURRENT_KEY || typeof delta.v !== "number") return;
        const level = levels[levelIndex];
        levelIndex += 1;
        const current = this.deps.getTension();
        this.deps.setTension({
          levels: level ? [...current.levels, level].slice(-TENSION_LEVEL_LIMIT) : current.levels,
          smoothed: delta.v,
          history: appendTensionHistory(current.history, { messageId: result.context.lastMessageId, level, smoothed: delta.v }),
        });
      });
    });
  }

  // Rollback drops committed boundaries, so the smoothed series is rebuilt from the surviving log
  // rather than unwound.
  replayCommitted() {
    const tension = defaultTension();
    const log = this.deps.getStateLog();
    const floor = log[0]?.context.lastMessageId;
    tension.history = floor === undefined ? [] : this.deps.getTension().history.filter((row) => row.messageId < floor);
    log.forEach((entry) => {
      entry.queue.applied.forEach((applied) => {
        const levels = applied.tensionLevels ?? [];
        let levelIndex = 0;
        applied.deltas.forEach((delta) => {
          if (delta.q !== TENSION_CURRENT_KEY || typeof delta.v !== "number") return;
          const level = levels[levelIndex];
          levelIndex += 1;
          if (level) tension.levels = [...tension.levels, level].slice(-TENSION_LEVEL_LIMIT);
          tension.smoothed = delta.v;
          tension.history = appendTensionHistory(tension.history, { messageId: entry.context.lastMessageId, level, smoothed: delta.v });
        });
      });
    });
    this.deps.setTension(tension);
    const kept = rollbackEngagement(this.readings, (log.at(-1)?.context.lastMessageId ?? -1) + 1);
    this.reset();
    this.readings = kept;
  }

  engagement(): EngagementReading | null {
    return this.deps.getStory() && this.deps.getState() ? this.readings.at(-1) ?? null : null;
  }

  private readEngagementNow(rows: readonly unknown[]): EngagementReading | null {
    const state = this.deps.getState();
    const signals = this.deps.engagement?.() ? this.deps.engagementSignals?.() : null;
    if (!state || !signals) return null;
    const reading = readEngagement({
      ...signals, log: this.deps.getStateLog(), tension: this.deps.getTension().history, lastMessageId: state.lastMessageId,
      playerTurns: playerTurnsOf(rows).filter((turn) => turn.id > state.checkpointStartedMessageId),
    });
    this.readings = recordEngagement(this.readings, reading);
    return reading;
  }

  private effectiveShape(): ArcTemplate | null {
    return this.deps.getPacing().shapeOverride ?? this.deps.getStory()?.arc_template ?? null;
  }

  expectedTension(): number | null {
    const state = this.deps.getState();
    const arc = this.deps.pathArc?.() ? {
      mode: "path" as const, playerTurns: playerTurnsInCheckpoint(state, this.deps.hosts.chat?.chatRows() ?? []),
      relax: relaxActive(this.deps.getTension().history, this.deps.getStateLog()),
    } : undefined;
    return computeExpectedTension(this.deps.getStory(), state, this.deps.getTensionTarget(), this.effectiveShape(), arc);
  }

  updateSteering() {
    const story = this.deps.getStory();
    const prompt = this.deps.hosts.prompt;
    if (!story || this.deps.ended?.() || this.withheld) {
      prompt.clearStoryExtensionPrompt(PACING_HINT_EXTENSION_KEY);
      this.clearGuidance();
      return;
    }
    const activeId = this.deps.getState()?.activeCheckpointId ?? null;
    const policy = agencyForCheckpoint(story, activeId);
    const expected = this.expectedTension(), tension = this.deps.getTension();
    const plain = getSteeringHint(tension.smoothed, expected, undefined, policy);
    const hint = plain && this.deps.holdStepDown?.() ? trialsKit()?.steppedHold(plain, tension.history, this.deps.getState(), expected, policy) ?? plain : plain;
    const active = activeId ? story.checkpointById[activeId] : null;
    const rows = this.deps.hosts.chat?.chatRows() ?? [];
    const turns = active?.stretch ? playerTurnsInCheckpoint(this.deps.getState(), rows) : 0;
    const oneShot = this.oneShotLine();
    const direction = this.direction;
    if (oneShot && direction && direction !== this.answered && asksPlayerDirection(oneShot.text)) this.asking = direction;
    const discovery = this.discoveryLine(story, active, rows);
    const stretch = this.stretchLine(story, active, rows, turns);
    const guidance = composeGuidanceBlock(active, policy, objectiveLineApplies(story, active, turns), this.memberLine(story, active), stretch,
      oneShot, this.lengthLine(), this.deps.placeAway?.() ?? null, this.holdLine(), this.decisiveLine(story, active), discovery);
    if (this.deps.getPacing().hintEnabled && hint) prompt.setStoryExtensionPrompt(PACING_HINT_EXTENSION_KEY, withoutCarriedClauses(hint.text, guidance), PACING_HINT_DEPTH);
    else prompt.clearStoryExtensionPrompt(PACING_HINT_EXTENSION_KEY);
    if (guidance) prompt.setStoryExtensionPrompt(GUIDANCE.key, guidance, GUIDANCE.depth);
    else this.clearGuidance();
  }

  private stretchLine(story: NormalizedStory, active: Checkpoint | null, rows: readonly unknown[], turns: number): string | null {
    const stretch = openStretch(active);
    if (!active) return null;
    const reading = this.readEngagementNow(rows);
    if (!stretch) return openPhase(active, turns) ? OPENING_LINE : this.stuckLine(story, active, rows, reading);
    const held = holdsPush(reading);
    const quiet = offersEncounters(active) && !held ? quietRead({ story, state: this.deps.getState(), log: this.deps.getStateLog(), playerTurnIds: playerTurnIds(rows) }) : null;
    const offer = quiet?.holds ? encounterOfferLine(this.deps.getEncounters?.(active.id) ?? []) : "";
    const stage = pullStage(stretch, turns);
    const pressure = reading?.pressure?.label ?? null;
    const shown = held ? null : stage;
    const answer = stage ? this.answerLine(reading) : null;
    return [pullLine(shown, stretchDestination(story, active.id), pressure, reading !== null), answer, offer].filter(Boolean).join("\n");
  }

  private discoveryLine(story: NormalizedStory, active: Checkpoint | null, rows: readonly unknown[]): string | null {
    const state = this.deps.getState();
    const turns = playerTurnIds(rows).filter((id) => id > (state?.checkpointStartedMessageId ?? -1)).map((id) => ({ id, text: String((rows[id] as { mes?: unknown })?.mes ?? "") }));
    const offer = this.deps.discoveries?.() ? discoveryOffer(story, active, state?.blackboard.values ?? {}, turns) : null;
    this.discovering = Boolean(offer && (this.deps.leadSafe ?? (() => true))(offer.text));
    return offer && this.discovering ? discoveryLine(offer.text) : null;
  }

  decisiveOn(): boolean { return this.deps.decisiveAct?.() === true; }

  private decisiveLine(story: NormalizedStory, active: Checkpoint | null): string | null {
    return this.decisiveOn() && decisiveActFor(story, active) === "player" ? DECISIVE_ACT_LINE : null;
  }

  private holdLine(): string | null {
    if (!this.deps.holdThreshold?.()) return null;
    const exits = (this.deps.nearExits?.() ?? []).filter((exit) => exit.reasons.some((reason) => reason !== "stretch"));
    const target = holdTarget(exits);
    const safe = this.deps.leadSafe ?? (() => true);
    return target && safe(target.toName) ? holdThresholdLine(target.toName) : null;
  }

  private answerLine(reading: EngagementReading | null): string | null {
    if (reading?.kind === "aftermath") return AFTERMATH_LINE;
    return reading?.kind === "pressure-advancing" && reading.pressure ? pressureLine(reading.pressure) : null;
  }

  private stuckLine(story: NormalizedStory, active: Checkpoint, rows: readonly unknown[], reading: EngagementReading | null): string | null {
    if (!this.deps.stuckLadder?.()) return null;
    const read = stuckRead({ story, state: this.deps.getState(), log: this.deps.getStateLog(), playerTurnIds: playerTurnIds(rows) });
    const safe = this.deps.leadSafe ?? (() => true);
    const leads = (active.leads ?? []).filter(safe);
    if (!read || (this.discovering && read.rung <= 1)) return null;
    if (read.rung < 1 || !reading || reading.kind === "repeating" || reading.kind === null) return stuckLine(read.rung, leads);
    if (reading.kind === "exploring-relationship") return null;
    if (reading.kind === "uncertain") return stuckInfoLine(leads[Math.min(read.rung, leads.length) - 1] ?? null);
    return this.answerLine(reading);
  }

  private memberLine(story: NormalizedStory, active: Checkpoint | null) {
    const id = this.withheld ? null : this.drafted;
    const text = guidanceForMember(active?.guidance, id);
    if (!id || !text) return null;
    const member = story.roster.find((entry) => entry.id === id);
    return { name: member?.name ?? id, text };
  }

  private oneShotLine() {
    const direction = this.direction;
    return direction && !this.withheld && this.drafted === direction.rosterId ? { name: direction.name, text: direction.text } : null;
  }

  private lengthLine(): string | null {
    const lead = this.withheld ? null : this.deps.leadLength?.() ?? null;
    return lead && this.drafted === lead.rosterId ? leadLengthLine(lead.name, lead.words, lead.settle === true) : null;
  }

  armDirection(member: string, text: string, scope: "call" | "draft" = "call"): (() => void) | null {
    const ref = member.trim().toLowerCase();
    const entry = this.deps.getStory()?.roster.find((candidate) => [candidate.id, candidate.name ?? ""].some((name) => name.trim().toLowerCase() === ref));
    if (!entry || !text.trim()) return null;
    const direction = { rosterId: entry.id, name: entry.name ?? entry.id, text: text.trim(), scope };
    this.direction = direction;
    this.updateSteering();
    return () => {
      if (this.direction !== direction) return;
      this.direction = null;
      this.updateSteering();
    };
  }

  draftGuidance(rosterId: string | null) {
    this.drafted = rosterId;
    if (this.asking?.rosterId !== rosterId) this.asking = null;
    this.updateSteering();
  }

  get holding(): boolean { return this.withheld; }

  takeAskingPlayer(speaker: string): boolean {
    const asking = this.asking;
    const ref = speaker.trim().toLowerCase();
    if (!asking || !ref || ![asking.rosterId, asking.name].some((name) => name.trim().toLowerCase() === ref)) return false;
    this.asking = null;
    this.answered = asking;
    return true;
  }

  releaseDraftGuidance() {
    this.drafted = null;
    if (this.direction?.scope === "draft") this.direction = null;
    this.setHold(false);
    this.updateSteering();
  }

  releaseStaleGuidanceHold() {
    if (!this.withheld) return;
    this.setHold(false);
    this.updateSteering();
  }

  withholdGuidance() {
    this.setHold(true);
    this.deps.hosts.prompt.clearStoryExtensionPrompt(PACING_HINT_EXTENSION_KEY);
    this.clearGuidance();
  }

  private setHold(held: boolean) {
    if (this.withheld === held) return;
    this.withheld = held;
    this.deps.onHoldChange?.();
  }

  private clearGuidance() {
    this.deps.hosts.prompt.clearStoryExtensionPrompt(GUIDANCE.key);
  }
}
