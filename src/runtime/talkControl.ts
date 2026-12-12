import { TALK_CHAIN_MAX_CAP, type RosterMember, type TalkControl } from "@engine/index";
import { chanceSeed, seededStream } from "@engine/chance";
import { resolveChainConfig, type TalkChainConfig } from "./talkChain";
import type { JudgeDirectorDecision, JudgeDirectorInput } from "@judge/index";
import {
  addressedMembers, buildCandidates, directlyAddressed, chooseByRules, findCandidate, latestPlayerLine,
  withAddressed, type DirectorWindowMessage, type TalkCandidate, type TalkDecisionSource,
} from "@talk/index";
import type { Decision, DirectorReply } from "./talkDirector";
import { decideChain, decideFirst } from "./talkDecide";
import type { PlanContext, TalkPacingHost, VoicePlan } from "./talkPacing";
import { IDLE_PACING, type TalkPacingApi } from "./talkPacingIdle";
import type { ChainEnd, ChainEndReason } from "./chainEnds";
import { handedTo, recordEnd, recordYield, voiceAsksPlayer, voiceMessage } from "./talkChainReads";
import { beginRun, type MessageWindow, type RunOwnership } from "./runToken";
import type { TalkDecisionAudit } from "./types";
import type { TalkDecisionKind } from "./talkStagecraftTypes";
import type { SourceRevision } from "@memory/audience";
import { WITHHOLDING_TYPES } from "./generationLifecycle";
import { log } from "@utils/log";
import type { WriteResult } from "@utils/writeResult";
import type { ChainState, PassState, CachedDecision, PendingDecision, Reconciled, SpokenVoice } from "./talkChainState";
import type { EmptyReplyOutcome } from "./emptyReply";

const namesOf = (candidates: TalkCandidate[]): string[] => candidates.map((candidate) => candidate.name);

const revisionKey = (revision: SourceRevision | null): string => (revision ? `${revision.swipeId ?? ""}/${revision.hash}` : "");

const RECOVERED: ReadonlySet<EmptyReplyOutcome> = new Set(["asked-again", "promoted"]);

const endedBy = (source: TalkDecisionSource): ChainEndReason => (source === "judge" || source === "director" ? source : "rules");

export { DIRECTOR_TIMEOUT_MS } from "./talkDirector";
export { DIRECTOR_MAX_TOKENS, DIRECTOR_WINDOW_MESSAGES, resolveChainConfig, type TalkChainConfig } from "./talkChain";

const LOUD_INTERCEPT_TYPE = "normal";
const QUIET_WRAPPER_TYPES = new Set([...WITHHOLDING_TYPES, "swipe", "continue"]);

export interface TalkCheckpointInfo {
  id: string;
  name: string;
  objective: string;
  storyTitle: string;
}

export interface TalkControlHost extends TalkPacingHost {
  isGroupChat(): boolean;
  getChatId(): string | null;
  getActiveTalkControl(): TalkControl | null;
  getRoster(): RosterMember[];
  getEnabledRosterIds(): string[];
  getLastSpeakerRosterId(): string | null;
  getDraftedRosterId(): string | null;
  getLastMessageId(): number;
  getWindow(): DirectorWindowMessage[];
  getCheckpointInfo(): TalkCheckpointInfo | null;
  getPendingCheckpointId?(): string | null;
  postsOpener?(checkpointId: string): boolean;
  callDirector(prompt: string, signal: AbortSignal): Promise<DirectorReply>;
  breakerOpen?(): boolean;
  directorSkip?(): boolean;
  judgeDirector?(input: JudgeDirectorInput): Promise<JudgeDirectorDecision | null>;
  getPlayerName?(): string;
  triggerMember(name: string): Promise<WriteResult | void>;
  recordDecision(audit: TalkDecisionAudit): void;
  recordChainEnd?(end: ChainEnd): void;
  getLastMessageRevision?(): SourceRevision | null;
  replyEmpty?(messageId: number): boolean;
  retriesEmpty?(messageId: number): boolean;
  random?(): (() => number) | null;
  /** Install-wide chain defaults, read at each turn. */
  getChainConfig?(): { enabled: boolean; max: number; stopOnTransition: boolean; holdExtraction: boolean };
  /** Hold cadence extraction while a chain is running (a checkpoint asked for it). */
  setExtractionHold?(hold: boolean): void;
  ownership: RunOwnership;
}

const PASS: Decision = { kind: "pass" };

export class TalkController {
  private cached: CachedDecision | null = null;
  private pending: PendingDecision | null = null;
  private forcedChid: number | null = null;
  private pass: PassState | null = null;
  private reconciled: Reconciled | null = null;
  private chain: ChainState | null = null;
  private inFlight = 0;
  private pacing: TalkPacingApi = IDLE_PACING;
  readonly ready: Promise<void>;
  private rendersReported = false;

  constructor(private readonly host: TalkControlHost, importer: () => Promise<typeof import("./talkPacing")> = () => import("./talkPacing")) {
    this.ready = importer().then(({ TalkPacing }) => { this.pacing = new TalkPacing(host); }, (error: unknown) => log.warn("talk pacing could not load", error));
  }

  chainPending(): boolean {
    return this.inFlight > 0;
  }

  private track(work: Promise<void>): Promise<void> {
    this.inFlight += 1;
    return work.finally(() => { this.inFlight -= 1; });
  }

  private trigger(name: string, chain: ChainState | null = null, mark: Reconciled | null = null): void {
    const refused = () => {
      if (mark && this.reconciled === mark) this.reconciled = null;
      if (chain && this.chain === chain) this.endChain("refused");
    };
    const started = this.host.triggerMember(name).then((result) => {
      if (!result || result.ok) return;
      log.info(`speaker direction: ${name} was not started: ${result.reason}`);
      refused();
    }).catch((error: unknown) => {
      refused();
      throw error;
    });
    void this.track(started).catch((error) => log.warn("speaker direction: the chosen voice could not be triggered", error));
  }

  onGenerationStarted(params: Record<string, unknown> | undefined, type: string | null = null) {
    this.forcedChid = params && typeof params.force_chid === "number" ? params.force_chid : null;
    if (this.forcedChid !== null && this.pass) this.pass.forced = true;
    if (type === LOUD_INTERCEPT_TYPE && this.forcedChid === null && !this.pass) {
      this.reconciled = null;
      this.yieldToPlayer();
    }
  }

  onPlayerMessage() {
    this.yieldToPlayer();
  }

  private yieldToPlayer() {
    if (!this.chain) return;
    this.chain.aborted = true;
    this.endChain("player");
  }

  onGenerationEnded() {
    this.forcedChid = null;
  }

  onReplyRendered(messageId: number | null, type: unknown) {
    if (messageId !== null) this.rendersReported = true;
    if (this.chain && messageId !== null && type === LOUD_INTERCEPT_TYPE && (this.host.getChatId() ?? "") === this.chain.chatId) {
      this.chain.voice = { messageId, rosterId: this.host.getLastSpeakerRosterId() };
    }
  }

  onWrapperStarted(payload: Record<string, unknown> | undefined) {
    const type = typeof payload?.type === "string" ? payload.type : "";
    const loud = !QUIET_WRAPPER_TYPES.has(type);
    const resume = type === "swipe" && this.chain?.recovering != null;
    this.pass = { loud, forced: false, spoke: false, key: null, resume };
    // A quiet/swipe/continue wrapper ends any chain: only a loud user turn opens one, and it does
    // so in `intercept` (a forced wrapper, i.e. a lone `/trigger`, must never start a chain).
    if (!loud && !resume) this.endChain("interrupted");
  }

  // The player pressed STOP: no further voice this turn.
  onGenerationStopped() {
    if (this.chain) this.chain.aborted = true;
    this.endChain("stopped");
  }

  async intercept(abort: (immediate: boolean) => void, type: string): Promise<void> {
    if (type !== LOUD_INTERCEPT_TYPE) return;
    if (this.forcedChid !== null) return;
    if (!this.host.isGroupChat()) return;
    const control = this.host.getActiveTalkControl();
    if (!control) return;
    // The first intercept of a loud, non-forced group pass opens this turn's chain.
    if (!this.chain) {
      this.chain = {
        key: this.passKey(), chatId: this.host.getChatId() ?? "", checkpointId: this.host.getCheckpointInfo()?.id ?? "", spokeCount: 0, aborted: false, hold: false, speakers: [],
        offScript: 0, expected: null, reservation: null, plan: null, first: null, release: null, endAfter: false, why: null, voice: null, recovering: null,
      };
    }
    const chain = this.chain;
    const decision = await this.ensureDecision(control, this.passKey());
    if (this.chain !== chain || chain.aborted) return;
    if (decision.kind === "pass") return;
    if (decision.kind === "silence" || decision.kind === "player") {
      abort(false);
      return;
    }
    const target = chain.spokeCount === 0 ? this.firstVoice(control, chain, decision) : decision;
    if (this.host.getDraftedRosterId() === target.rosterId) {
      if (chain.spokeCount === 0 && !chain.plan) this.startFirst(chain);
      if (this.pass) this.pass.spoke = true;
      return;
    }
    abort(false);
  }

  private firstVoice(control: TalkControl, chain: ChainState, decision: Extract<Decision, { kind: "member" }>): VoicePlan {
    if (chain.first) return chain.first;
    chain.offScript = control.chain && control.chain.mode === "scripted" && decision.source === "mention" ? 1 : 0;
    const context = this.planContext(control, chain, null);
    const chosen = findCandidate(context.candidates, decision.name);
    const scripted = control.chain && control.chain.mode === "scripted";
    const lead = findCandidate(buildCandidates(control, this.host.getRoster(), this.host.getEnabledRosterIds()), control.lead);
    const voice = !chosen ? this.pacing.plain(decision) : scripted ? this.pacing.plain(chosen) : this.pacing.opening(chosen, decision.source, context, this.playerNamed(), lead);
    chain.first = this.pacing.address(voice, context, true);
    chain.firstEligible = namesOf(context.candidates);
    chain.expected = chain.first.rosterId;
    return chain.first;
  }

  private playerNamed(): boolean {
    const window = this.host.getWindow();
    const { line, members } = this.addressed(window);
    return line >= 0 && (members.length > 0 || directlyAddressed(this.host.getRoster(), window[line].text) !== null);
  }

  private startFirst(chain: ChainState): VoicePlan | null {
    const first = chain.first;
    if (!first) return null;
    if (first.source) this.recordPlan(first, chain, chain.firstEligible);
    const { reservation, refused } = this.pacing.reserve(first);
    const voice = refused ? this.pacing.plain(first) : first;
    Object.assign(chain, { reservation, plan: voice, expected: voice.rosterId, endAfter: voice.yieldAfter, release: this.pacing.arm(voice) });
    return voice;
  }

  onWrapperFinished(): Promise<void> {
    return this.track(this.finishWrapper());
  }

  private async finishWrapper(): Promise<void> {
    const pass = this.pass;
    this.pass = null;
    if (pass?.resume) { await this.resume(); return; }
    if (!pass || !pass.loud) return;
    if (!this.host.isGroupChat()) return;
    const control = this.host.getActiveTalkControl();
    if (!control) return;
    if (pass.spoke || pass.forced) {
      await this.advanceChain(control);
      return;
    }
    // Nobody spoke this pass: the reconcile triggers the chosen speaker, whose own wrapper then
    // continues the chain (advanceChain counts voices, and the first was never a voice).
    const key = pass.key ?? this.decisionKey();
    const decision = await this.ensureDecision(control, key);
    if (decision.kind !== "member") {
      if (decision.kind !== "pass" && this.chain?.spokeCount === 0) this.endChain(endedBy(decision.source));
      return;
    }
    if (this.reconciled?.key === key && this.reconciled.run?.stillOwns() !== false) return;
    const mark: Reconciled = { key, run: this.cached?.key === key ? this.cached.run : null };
    this.reconciled = mark;
    const chain = this.chain;
    const first = chain && chain.spokeCount === 0 && !chain.plan && !chain.aborted ? this.startFirst(chain) : null;
    if (first) this.trigger(first.name, chain, mark);
    else this.trigger(decision.name, null, mark);
  }

  onEmptyReplyOutcome(messageId: number, outcome: EmptyReplyOutcome): void {
    if (this.chain?.recovering?.messageId !== messageId) return;
    if (outcome === "asked-again") void this.track(this.resume());
    else if (!RECOVERED.has(outcome)) this.endChain("empty");
  }

  private resume(): Promise<void> {
    const chain = this.chain;
    const parked = chain?.recovering ?? null;
    if (!chain || !parked) return Promise.resolve();
    chain.recovering = null;
    const control = this.host.getActiveTalkControl();
    if (!control || (this.host.getChatId() ?? "") !== chain.chatId) { this.endChain("interrupted"); return Promise.resolve(); }
    return this.advanceChain(control, parked);
  }

  private settleSpoken(chain: ChainState): SpokenVoice {
    const lastSpeaker = chain.voice?.rosterId ?? this.host.getLastSpeakerRosterId() ?? chain.expected;
    const silent = !chain.voice && (this.rendersReported || this.host.getWindow().at(-1)?.isUser === true);
    const rendered = silent ? null : voiceMessage(chain, lastSpeaker, this.host.getLastMessageId());
    const messageId = chain.voice?.messageId ?? this.host.getLastMessageId();
    this.settleVoice(chain, rendered);
    return { messageId, lastSpeaker };
  }

  private parkOrEnd(chain: ChainState, spoken: SpokenVoice, resumed: boolean): void {
    if (!resumed && this.host.retriesEmpty?.(spoken.messageId)) chain.recovering = spoken;
    else this.endChain("empty");
  }

  private endChain(reason: ChainEndReason | null = null): void {
    const chain = this.chain;
    if (chain?.hold) this.host.setExtractionHold?.(false);
    if (chain) {
      this.pacing.settle(chain.reservation, null, null);
      chain.release?.();
      if (reason) recordEnd(this.host, chain, reason);
    }
    this.chain = null;
  }

  private candidates(control: TalkControl, addressed: TalkCandidate[]): TalkCandidate[] {
    const all = withAddressed(buildCandidates(control, this.host.getRoster(), this.host.getEnabledRosterIds()), addressed);
    return control.chain && control.chain.mode === "scripted" ? all : this.pacing.capLead(all, control, addressed);
  }

  private planContext(control: TalkControl, chain: ChainState, lastSpeaker: string | null): PlanContext {
    return { control, candidates: this.candidates(control, this.addressed(this.host.getWindow()).members), spoken: chain.speakers, lastSpeaker };
  }

  private settleVoice(chain: ChainState, rendered: number | null) {
    this.pacing.settle(chain.reservation, rendered, chain.plan);
    chain.release?.();
    Object.assign(chain, { reservation: null, plan: null, release: null, voice: null });
  }

  private launch(plan: VoicePlan, chain: ChainState, config: TalkChainConfig, eligible: string[]) {
    if (plan.source) this.recordPlan(plan, chain, eligible);
    const { reservation, refused } = this.pacing.reserve(plan);
    if (refused) { this.endChain("budget"); return; }
    Object.assign(chain, { expected: plan.rosterId, reservation, plan, endAfter: plan.yieldAfter, release: this.pacing.arm(plan) });
    if (!chain.hold && config.holdExtraction) {
      chain.hold = true;
      this.host.setExtractionHold?.(true);
    }
    this.trigger(plan.name, chain);
  }

  private recordPlan(plan: VoicePlan, chain: ChainState, eligible?: string[]) {
    this.host.recordDecision({
      at: new Date().toISOString(), messageId: this.host.getLastMessageId(), checkpointId: this.host.getCheckpointInfo()?.id ?? chain.checkpointId,
      chosenRosterId: plan.rosterId, chosenName: plan.name, source: plan.source ?? "rules", latencyMs: 0, chainStep: chain.spokeCount, ...(eligible ? { eligible } : {}), ...this.stamp("member"),
    });
  }

  private chainConfig(control: TalkControl): TalkChainConfig | null {
    const system = this.host.getChainConfig?.();
    return system ? resolveChainConfig(control, system) : null;
  }

  // A loud wrapper just produced a voice (or a forced trigger did). Decide who answers next, or end.
  private async advanceChain(control: TalkControl, parked: SpokenVoice | null = null): Promise<void> {
    const chain = this.chain;
    if (!chain || chain.aborted) { this.endChain(); return; }
    const spoken = parked ?? this.settleSpoken(chain);
    const lastSpeaker = spoken.lastSpeaker;
    const config = this.chainConfig(control);
    if (!config || !config.enabled) { this.endChain("off"); return; }
    if (!parked) {
      chain.spokeCount += 1;
      if (lastSpeaker) chain.speakers.push(lastSpeaker);
      chain.expected = null;
    }
    if (this.host.replyEmpty?.(spoken.messageId)) { this.parkOrEnd(chain, spoken, parked !== null); return; }
    const owed = config.mode === "director" && this.pacing.owed() > 0;
    const leadDue = config.mode !== "scripted" && this.leadDue(control, chain, lastSpeaker);
    if (!owed && !leadDue && (chain.endAfter || this.pacing.yielded() || (config.yieldOnQuestion && voiceAsksPlayer(this.host)))) { recordYield(this.host, chain); this.endChain("yield"); return; }
    if (chain.spokeCount >= (owed ? TALK_CHAIN_MAX_CAP : config.max)) { this.endChain("cap"); return; }
    if (this.sceneMoves(chain, config)) { this.endChain("transition"); return; }
    const run = beginRun(this.host.ownership, this.window());
    const context = this.planContext(control, chain, lastSpeaker);
    const reaction = config.mode === "director" && !owed ? this.pacing.reaction(context) : null;
    const scripted = config.mode === "scripted" ? this.scriptedSpeaker(config, chain.spokeCount - chain.offScript) : null;
    const next = reaction ?? (scripted ? { name: scripted, source: null } : config.mode === "scripted" ? null : await this.decideChainSpeaker(control, config, chain));
    if (this.chain !== chain || chain.aborted) return;
    if (!run.stillOwns()) { this.endChain("interrupted"); return; }
    if (!next) { this.endChain(config.mode === "scripted" ? "script" : chain.why ?? "rules"); return; }
    if (this.sceneMoves(chain, config)) { this.endChain("transition"); return; }
    const candidate = findCandidate(context.candidates, next.name);
    if (!candidate || this.repeats(control, config, chain, candidate.rosterId)) { this.endChain("rules"); return; }
    const voice = reaction ?? (config.mode === "director" ? this.pacing.spotlight(candidate, next.source, context) : this.pacing.plain(candidate));
    this.launch(this.pacing.address(voice, context), chain, config, namesOf(context.candidates));
  }

  private leadDue(control: TalkControl, chain: ChainState, lastSpeaker: string | null): boolean {
    const candidates = this.planContext(control, chain, lastSpeaker).candidates.filter((candidate) => candidate.rosterId !== chain.speakers.at(-1));
    return this.pacing.leadOwed(candidates, control) !== null;
  }

  private repeats(control: TalkControl, config: TalkChainConfig, chain: ChainState, rosterId: string): boolean {
    if (config.mode !== "scripted" && rosterId === chain.speakers.at(-1)) return true;
    return control.no_repeat !== false && chain.speakers.includes(rosterId);
  }

  private sceneMoves(chain: ChainState, config: TalkChainConfig): boolean {
    const current = this.host.getCheckpointInfo()?.id ?? "";
    const entered = [current === chain.checkpointId ? null : current, this.host.getPendingCheckpointId?.() ?? null]
      .filter((id): id is string => id !== null);
    return entered.length > 0 && (config.stopOnTransition || entered.some((id) => this.host.postsOpener?.(id) === true));
  }

  private scriptedSpeaker(config: TalkChainConfig, index: number): string | null {
    // index counts voices so far, so the next scripted speaker is the one at that position.
    return config.sequence[index] ?? null;
  }

  // Hand back to the player is only offered when the checkpoint asks for it. With no judge or LLM
  // director there is nothing to say "enough", so the chain stops rather than let the rules loop.
  private async decideChainSpeaker(control: TalkControl, config: TalkChainConfig, chain: ChainState): Promise<{ name: string; source: TalkDecisionSource } | null> {
    const window = this.host.getWindow();
    const { line, members } = this.addressed(window);
    const justSpoke = chain.speakers.at(-1);
    const fresh = (candidate: TalkCandidate) => candidate.rosterId !== justSpoke && (control.no_repeat === false || !chain.speakers.includes(candidate.rosterId));
    const present = this.candidates(control, members);
    const eligible = namesOf(present);
    const candidates = present.filter(fresh);
    if (!candidates.length) return null;
    const answered = new Set(window.slice(line + 1).map((message) => message.speaker.trim().toLowerCase()));
    const pending = members.filter((member) => fresh(member) && !answered.has(member.name.trim().toLowerCase()));
    const messageId = this.host.getLastMessageId();
    const checkpointId = this.host.getCheckpointInfo()?.id ?? chain.checkpointId;
    const revision = this.host.getLastMessageRevision?.() ?? null;
    const handed = pending.length ? null : handedTo(this.host.getRoster(), window, candidates);
    const owedLead = pending.length || handed ? null : this.pacing.leadOwed(candidates, control);
    const ruled = pending.length === 1 || handed ? { next: handed ?? pending[0], source: "mention" as const } : owedLead ? { next: owedLead, source: "rules" as const } : null;
    if (ruled) {
      this.host.recordDecision({
        at: new Date().toISOString(), messageId, checkpointId, chosenRosterId: ruled.next.rosterId, chosenName: ruled.next.name,
        source: ruled.source, latencyMs: 0, chainStep: chain.spokeCount, eligible, ...this.stamp("member"),
      });
      return { name: ruled.next.name, source: ruled.source };
    }
    const pool = pending.length ? pending : candidates;
    const handBack = !pending.length && config.stopOnPlayer;
    const run = beginRun(this.host.ownership, this.window());
    const startedAt = Date.now();
    const ask = { control, candidates: pool, window, handBack, sceneWork: this.sceneWork(window), leadPreferred: this.pacing.leadPreferred() };
    const decision = await decideChain(this.host, ask, this.host.directorSkip?.() === true);
    if (!run.stillOwns() || this.chain !== chain || chain.aborted || !decision || decision.kind === "pass") return null;
    if (decision.kind !== "member") {
      chain.why = endedBy(decision.source);
      this.host.recordDecision({
        at: new Date().toISOString(), messageId, checkpointId, chosenRosterId: null, chosenName: null,
        source: decision.source, latencyMs: Date.now() - startedAt, chainStep: chain.spokeCount, eligible,
        ...(decision.judge ? { judge: decision.judge } : {}),
        ...(decision.spanId ? { spanId: decision.spanId } : {}), ...this.stamp(handBack && decision.kind === "player" ? "player" : "silence", revision),
      });
      return null;
    }
    this.host.recordDecision({
      at: new Date().toISOString(), messageId, checkpointId, chosenRosterId: decision.rosterId, chosenName: decision.name,
      source: decision.source, latencyMs: Date.now() - startedAt, chainStep: chain.spokeCount, eligible,
      ...(decision.judge ? { judge: decision.judge } : {}),
      ...(decision.spanId ? { spanId: decision.spanId } : {}), ...this.stamp("member"),
    });
    return { name: decision.name, source: decision.source };
  }

  private stamp(kind: TalkDecisionKind, revision = this.host.getLastMessageRevision?.() ?? null): { kind: TalkDecisionKind; revision: SourceRevision | null } {
    return { kind, revision };
  }

  private decisionKey(): string {
    const revision = revisionKey(this.host.getLastMessageRevision?.() ?? null);
    return `${this.host.getChatId() ?? "?"}:${this.host.getCheckpointInfo()?.id ?? "?"}:${this.host.getLastMessageId()}:${revision}`;
  }

  private passKey(): string {
    if (!this.pass) return this.decisionKey();
    if (!this.pass.key) this.pass.key = this.decisionKey();
    return this.pass.key;
  }

  private window(): MessageWindow | null {
    const messages = this.host.getWindow();
    const to = this.host.getLastMessageId();
    if (!messages.length || to < 0) return null;
    return { from: Math.max(0, to - messages.length + 1), to };
  }

  private async ensureDecision(control: TalkControl, key: string): Promise<Decision> {
    const cached = this.cached;
    if (cached?.key === key && cached.run.stillOwns()) return cached.decision;
    this.cached = null;

    const existing = this.pending;
    if (existing?.key === key && existing.run.stillOwns()) {
      const joined = await existing.promise;
      return existing.run.stillOwns() ? joined : PASS;
    }

    const run = beginRun(this.host.ownership, this.window());
    const messageId = this.host.getLastMessageId();
    const checkpointId = this.host.getCheckpointInfo()?.id ?? "";
    const startedAt = Date.now();
    const seen = { eligible: [] as string[] };
    const mine: PendingDecision = { key, promise: this.computeDecision(control, seen), run };
    this.pending = mine;
    const decision = await mine.promise;
    if (this.pending === mine) this.pending = null;
    if (!run.stillOwns()) return PASS;

    this.cached = { key, decision, run, messageId, checkpointId };
    if (decision.kind !== "pass") {
      this.host.recordDecision({
        at: new Date().toISOString(),
        messageId,
        checkpointId,
        chosenRosterId: decision.kind === "member" ? decision.rosterId : null,
        chosenName: decision.kind === "member" ? decision.name : null,
        source: decision.source,
        latencyMs: Date.now() - startedAt,
        eligible: seen.eligible,
        ...(decision.judge ? { judge: decision.judge } : {}),
        ...(decision.spanId ? { spanId: decision.spanId } : {}),
        ...this.stamp(decision.kind === "member" ? "member" : "silence"),
      });
    }
    return decision;
  }

  private async computeDecision(control: TalkControl, seen: { eligible: string[] }): Promise<Decision> {
    const window = this.host.getWindow();
    const { line, members } = this.addressed(window);
    const addressedNow = line === window.length - 1 ? members : [];
    const candidates = this.candidates(control, addressedNow);
    seen.eligible = namesOf(candidates);
    if (!candidates.length) return { kind: "pass" };
    // A scripted chain fixes the voice order: the first is the first line of the sequence.
    const scripted = control.chain && control.chain.mode === "scripted" ? findCandidate(candidates, control.chain.sequence?.[0]) : null;
    const [addressee] = addressedNow.length === 1 ? addressedNow : [];
    if (scripted && addressee && addressee.rosterId !== scripted.rosterId) return { kind: "member", rosterId: addressee.rosterId, name: addressee.name, source: "mention" };
    if (scripted) return { kind: "member", rosterId: scripted.rosterId, name: scripted.name, source: "rules" };
    return decideFirst(this.host, {
      control, candidates, window, handBack: false, sceneWork: this.sceneWork(window), leadPreferred: this.pacing.leadPreferred(),
      lastText: window.length ? window[window.length - 1].text : "", skip: this.host.directorSkip?.() === true, breakerOpen: this.host.breakerOpen?.() === true,
      fallback: (pool, source) => this.chooseFallback(control, pool, source),
    });
  }

  private sceneWork(window: DirectorWindowMessage[]): boolean {
    const last = window.at(-1);
    const player = this.host.getPlayerName?.()?.trim().toLowerCase() ?? "";
    if (!last || !player || last.speaker.trim().toLowerCase() === player) return true;
    return Boolean(this.chain && (this.host.getCheckpointInfo()?.id ?? "") !== this.chain.checkpointId);
  }

  private addressed(window: DirectorWindowMessage[]): { line: number; members: TalkCandidate[] } {
    const line = latestPlayerLine(window, this.host.getPlayerName?.() ?? "");
    return { line, members: line < 0 ? [] : addressedMembers(this.host.getRoster(), this.host.getEnabledRosterIds(), window[line].text) };
  }

  private chooseFallback(control: TalkControl, pool: TalkCandidate[], source: TalkDecisionSource): Decision {
    const chosen = chooseByRules(control, pool, {
      lastSpeakerRosterId: this.host.getLastSpeakerRosterId(), leadEligible: this.sceneWork(this.host.getWindow()) && this.pacing.leadPreferred(),
      random: this.host.random?.() ?? seededStream(chanceSeed(["talk-unseeded", this.decisionKey()])),
    });
    return chosen ? { kind: "member", rosterId: chosen.rosterId, name: chosen.name, source } : { kind: "pass" };
  }
}
