import { memorySightings, nameIndexOf, sameCharacterCandidates } from "@memory/nameFold";
import { buildCastNames } from "./castNameMap";
import {
  agencyFor, gateKeys, milestoneEarned, valueReader, visibleQuestTitles, type ValidationError,
  type ApplyQueueEntry, type BoundaryLogEntry, type EngineState, type NormalizedStory, type StoryEngine,
} from "@engine/index";
import type { DriverContext } from "@copilot/index";
import { shownDeferred, castVoices, PUT_OFF_LABEL, sceneFieldsInConflict, withoutExcludedThreads, shownMemory, type LedgerView, type MemoryEntry, type MemoryInjectionView } from "@memory/index";
import { curatorLorebooks, mineRepetition, replyTexts } from "@stagecraft/index";
import { judgeRouteGaps } from "@judge/readiness";
import { confirmedSceneFacts, isSceneStale } from "@judge/scene";
import { judgeMeterView, openBreakerOf } from "@judge/settings";
import { buildConvergenceReadout, buildPendingDeltas, buildStoryIdentity, buildTensionSnapshot, playerLastTransition } from "./snapshot";
import { currentThreads, latestScene } from "./recapCurrent";
import { buildNarrativeStatus, inPlayerVoice, playerLocation, voicedRows, sceneHeadline, type NarrativeTransition, type RollbackNotice, type RollbackUnavailable } from "./narrative";
import { agencyRecovery as agencyRecoveryOf, playerTurnIds, REFUSAL_PLAYER_TEXT, type AgencyRecovery } from "./agencyRecovery";
import { jumpIndex } from "./messageJump";
import { firstLines } from "./castInPlay";
import { thoughtOnlyMessageIds } from "./emptyReply";
import type { MessageFingerprints } from "./fingerprints";
import { derivePipelineStatus, expansionInFlight, playerPendingCount, type PipelineStatus } from "./pipeline";
import { playerSaveNotice } from "./saveHealth";
import { blobMismatch, getSelectedStoryId, hasOpenChat, hasOpenGroup, hasPersistedRuntime, openChatId, UNREADABLE_NOTICE } from "./persistence";
import { noGroupView } from "./noGroup";
import { getGlobalSettings } from "./settingsStore";
import { resolveFeatures } from "./featureResolve";
import { memberRepetitionRows } from "./deliveryPort";
import { noChatView } from "./noChat";
import { shownPlayerText } from "./stretchTurns";
import { findStoryRecord, listStoryRecords } from "./storyLibrary";
import { orphanedLorebooks, reapDecisions } from "./mirrorReaper";
import { loreEvidenceView } from "./worldInfoEvidence";
import { samplerOverlay } from "./samplerOverlay";
import { exampleDropView, loreBudgetView, loreChanceView, scanGateView, wiGatingStatus } from "./worldInfoMode";
import { globalStoryLore } from "./storyLore";
import { stylesheetMissing } from "./stylesheet";
import { servedBuildMismatch } from "./servedBuild";
import { stateSize } from "./stateSize";
import { libraryLost } from "./libraryIndexPort";
import { extensionConflicts } from "./extensionConflicts";
import { tunnelVision } from "./tunnelVision";
import { tavernOs } from "./tavernOs";
import { copierWarning, switchedOnCopiers } from "./transcriptCopiers";
import { competingScenarios, scenarioFrame, type ScenarioFrame } from "./storyScenario";
import { harvestWaitsOnThought, repliesCarryNoThought } from "./thinkingSilence";
import { replyContextNow, type ContextOverServer } from "./replyContext";
import { buildForeignRows, buildNextTurnCost, buildNextTurnPreview, type NextTurnSourceBlock } from "./nextTurn";
import { promptCost } from "./promptCost";
import { promptBuckets } from "./promptBuckets";
import { roleHealth } from "./roleHealth";
import { buildModelCalls } from "./modelCalls";
import type { InlineSources, InlineView } from "./inlineTimeline";
import { effectiveInlineLevel } from "./settingsModel";
import { readChatIdentity } from "./chatIdentity";
import { briefingState } from "./briefing";
import { playerSetupView } from "./playerSetup";
import { personaRead, personaVoice } from "./playerSetupPort";
import { isRecord } from "@utils/guards";
import { chapterKit, storyEnded } from "./chapterPort";
import { composeRolls, createChance, reconstructQualityRolls } from "./rolls";
import { checkRolls } from "./storyCheckDraws";
import { observationKit } from "./observationRecords";
import { gameSlices } from "./gameSnapshot";
import { recapCardSections, recapSection } from "./recapPort";
import { patternRecapLines, patternSlices } from "./patternsPort";
import { lifeAuthorSlice } from "./lifeSnapshot";
import { factionAuthorSlice } from "./factionSnapshot";
import { carrySlice } from "./carryPort";
import { livingSlice } from "./livingSnapshot";
import { promisesSlice } from "./promiseSnapshot";
import { rumorAuthorSlice } from "./rumorPort";
import { graphEpoch } from "@generation/living/fold";
import { buildPresence } from "./presence";
import { deriveTurn } from "./yourMove";
import { readPlaysIndex } from "./playsIndexHost";
import { imageHealth } from "./imageHealth";
import { cardSurface } from "./cardLedger";
import { busyWork } from "./busy";
import type { PlaysIndex } from "./playsIndex";
import type { ExtensionPromptBlocks } from "@services/STAPI";
import type { ExtractionHealth } from "@extraction/index";
import type { ScopeSourceContext } from "@extraction/scopeSources";
import type { CopilotCoordinator } from "./coordinators/copilotCoordinator";
import type { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import type { PacingCoordinator } from "./coordinators/pacingCoordinator";
import type { LastFiredTransition, LoadedStory, PayloadCapture, RuntimeExtras, RuntimeSnapshot } from "./types";

// The single composed model the UI subscribes to. Everything a rendering component needs lives
// here — read-models the coordinators own (ledger, driver, nudge) are handed in rather than
// pulled by the component, so one subscription is the whole contract (finding I2).
const readerFields = (reader: { reader: "judge" | "llm"; confidence?: number } | undefined) => (reader
  ? { reader: reader.reader, ...(reader.confidence !== undefined ? { confidence: reader.confidence } : {}) }
  : {});

const playerTransition = (story: NormalizedStory | null, boundaryLog: BoundaryLogEntry[]): NarrativeTransition | null => playerLastTransition(story, boundaryLog);

const publishedIntro = (story: NormalizedStory | null) => story?.player_intro || story?.description || null;

const loreViews = (chatId: string | null | undefined) => {
  const view = loreChanceView();
  return { loreWeightedGroups: view && chatId && view.chatId === chatId && view.weightedGroups.length ? view.weightedGroups : undefined, loreBudget: loreBudgetView(chatId ?? null),
    exampleDrops: exampleDropView(chatId ?? null) };
};

export interface SnapshotSources {
  loaded: LoadedStory | null;
  state: EngineState | null;
  extras: RuntimeExtras;
  validationErrors: ValidationError[];
  status: string;
  pendingWrites: ApplyQueueEntry[];
  boundaryLog: BoundaryLogEntry[];
  expectedTension: number | null; engagement: RuntimeSnapshot["tension"]["engagement"];
  openThreads: string[];
  canon: string;
  lastRollback: RollbackNotice | null;
  rollbackUnavailable: RollbackUnavailable | null;
  ledger: LedgerView[];
  memoryInjection?: MemoryInjectionView | null;
  privateBlocks?: NextTurnSourceBlock[];
  secretsHeld?: boolean;
  groupChat?: boolean;
  driver: DriverContext | null;
  activeNudge: string | null;
  payloadCaptures: PayloadCapture[];
  /** Every extension prompt ST holds right now, ours and other extensions'. */
  promptBlocks: ExtensionPromptBlocks;
  /** The open chat: counts the player's own lines in it (a refusal counts turns, not replies), and
   * Reads its messages against the stored fingerprints for "changed since". */
  chat: readonly unknown[];
  fingerprints: MessageFingerprints | null;
  extractionHealth?: ExtractionHealth | null;
  characters?: ReadonlyArray<{ avatar?: string; name?: string }>;
  copiersOn?: readonly string[];
  contextOverServer?: ContextOverServer | null;
  scenarioFrame?: ScenarioFrame | null;
  chatId?: string | null;
  plays?: PlaysIndex;
  resting?: (text: string) => string; shared?: (entries: MemoryEntry[]) => MemoryEntry[];
  scopeContext?: ScopeSourceContext;
  enabled?: readonly string[];
  generating?: boolean;
  cuesAuthor?: import("./cuePort").CuesAuthorView | null;
  echoesAuthor?: import("@engine/life/echoView").EchoAuthorView | null;
  secretGrid?: import("./whoKnows").SecretGridInputs | null;
  skip?: import("./skipGate").SkipView | null;
}

export interface SnapshotPort {
  loaded: LoadedStory | null;
  engine: StoryEngine;
  extras: RuntimeExtras;
  validationErrors: ValidationError[];
  status: string;
  notices: { lastRollback: RollbackNotice | null; rollbackUnavailable: RollbackUnavailable | null };
  memory: MemoryCoordinator;
  pacing: PacingCoordinator;
  copilot: CopilotCoordinator;
  payloadCaptures: PayloadCapture[];
  extractionHealth: ExtractionHealth | null;
  fingerprints: MessageFingerprints | null;
  promptBlocks: ExtensionPromptBlocks;
  chat: readonly unknown[];
  characters?: ReadonlyArray<{ avatar?: string; name?: string }>;
  chatId?: string | null;
  scopeContext?: ScopeSourceContext;
  enabled?: readonly string[];
  generating?: boolean;
  cues?: Pick<import("./cuePort").CuePort, "authorView">;
  echoes?: Pick<import("./echoPort").EchoPort, "authorView">;
  skip?: Pick<import("./skipPort").SkipPort, "view">;
}

export const snapshotSources = (port: SnapshotPort): SnapshotSources => ({
  loaded: port.loaded,
  state: port.loaded ? port.engine.serialize() : null,
  extras: port.extras,
  validationErrors: port.validationErrors,
  status: port.status,
  pendingWrites: port.loaded ? port.engine.pendingWrites : [],
  boundaryLog: port.loaded ? port.engine.stateLog : [],
  expectedTension: port.loaded ? port.pacing.expectedTension() : null, engagement: port.pacing.engagement(),
  openThreads: port.memory.getOpenArcs(),
  resting: port.memory.injector.restingFilter(), shared: (entries) => port.memory.injector.sharedRows(entries),
  canon: port.memory.canon.getCanonProse(),
  ...port.notices,
  ...port.memory.injector.readModels(),
  driver: port.copilot.getDriverContext(),
  activeNudge: port.copilot.getActiveNudge(),
  payloadCaptures: port.payloadCaptures,
  extractionHealth: port.extractionHealth,
  promptBlocks: port.promptBlocks,
  chat: port.chat,
  fingerprints: port.fingerprints,
  characters: port.characters ?? [],
  copiersOn: switchedOnCopiers(),
  contextOverServer: replyContextNow(),
  scenarioFrame: scenarioFrame(),
  chatId: port.loaded ? port.chatId ?? null : null,
  plays: readPlaysIndex(),
  scopeContext: port.scopeContext,
  enabled: port.enabled,
  generating: port.generating,
  cuesAuthor: port.cues?.authorView(port.extras.ui.authorView),
  echoesAuthor: port.echoes?.authorView(port.extras.ui.authorView),
  secretGrid: port.extras.ui.authorView ? port.memory.injector.secretGridInputs() : null,
  skip: port.loaded ? port.skip?.view(port.generating) ?? null : null,
});

const routeGaps = () => {
  const { judge, stagecraft } = getGlobalSettings();
  return judgeRouteGaps(judge, stagecraft.wardenEnabled && stagecraft.wardenAcceptMode !== "off");
};

const lastFiredTransition = (log: BoundaryLogEntry[], story: NormalizedStory | null, activeCheckpointId: string | undefined): LastFiredTransition | null => {
  const entry = [...log].reverse().find((candidate) => candidate.fired?.to === activeCheckpointId);
  if (!entry?.fired) return null;
  return {
    from: entry.fired.from,
    to: entry.fired.to,
    keys: gateKeys(entry.fired.gate),
    checkpointName: story?.checkpointById[entry.fired.to]?.name ?? entry.fired.to,
  };
};

export const CHAT_LOADING_STATUS = "Loading this chat's story";

const noGroupOf = () => noGroupView({
  chatOpen: hasOpenChat(), groupOpen: hasOpenGroup(), chatId: openChatId(), selectedStoryId: hasOpenGroup() ? null : getSelectedStoryId(),
  titleOf: (id) => findStoryRecord(id)?.title ?? null,
});

let inlineComposer: ((sources: InlineSources) => InlineView) | null = null;
let consoleSlice: typeof import("./authorConsole").consoleAuthorSlice | null = null;
let inChatSlice: (...args: Parameters<typeof import("./inChat").inChatSlice>) => RuntimeSnapshot["inChat"] = () => null;

export const loadInlineComposer = async () => {
  inlineComposer = (await import("./inlineTimeline")).composeInlineTimeline;
  consoleSlice = (await import("./authorConsole")).consoleAuthorSlice;
  inChatSlice = (await import("./inChat")).inChatSlice;
};

const gateQualitiesOf = (story: NormalizedStory | null, activeId: string | undefined): string[] => (story && activeId
  ? [...new Set((story.outgoingByCheckpoint[activeId] ?? []).flatMap((transition) => gateKeys(transition.gate)))].filter((key) => Boolean(story.qualityByKey[key]))
  : []);

const activeOf = (story: NormalizedStory | null, state: EngineState | null) => {
  const active = state && story ? story.checkpointById[state.activeCheckpointId] ?? null : null;
  return { active, lost: state && story && !active ? state.activeCheckpointId : null };
};

const recentEmptyReplies = (chat: readonly unknown[], window: number): number[] => {
  const from = Math.max(0, chat.length - Math.max(1, window));
  return thoughtOnlyMessageIds(chat.slice(from)).map((index) => index + from);
};

const authorMoves = (extras: RuntimeExtras) => extras.journal.filter((record) => record.kind === "author");

const inlineView = (sources: SnapshotSources, story: NormalizedStory | null, live: { tension: RuntimeSnapshot["tension"]; pipeline: PipelineStatus; agencyRecovery: boolean },
  castNames: Record<string, string>) => {
  const { extras, extras: { memory } } = sources;
  const { inline: settings, authorView } = extras.ui;
  if (!inlineComposer) {
    const level = effectiveInlineLevel(settings.level, authorView);
    return { level, requested: settings.level, window: settings.window, categories: settings.categories, newestMessageId: sources.chat.length - 1, byMessage: {} };
  }
  return inlineComposer({
    story, settings: extras.ui.inline, authorView: extras.ui.authorView, chatLength: sources.chat.length,
    boundaryLog: sources.boundaryLog, audits: extras.extraction.audits, pending: sources.pendingWrites, reconciliation: extras.extraction.reconciliationEvents,
    memory: { entries: memory.entries, arcs: memory.arcs, derived: memory.derived, conflicts: memory.conflicts, verifyDrops: memory.verifyDrops },
    loreFired: extras.lore.fired, talkDecisions: extras.talk.decisions, judgeCalls: extras.judge.calls, proposals: extras.stagecraft.proposals,
    curatorPass: extras.stagecraft.lastPass, effects: extras.effects.ledger, tensionHistory: extras.tension.history,
    tension: { expected: live.tension.expected, hint: live.tension.hint?.text ?? null }, payloadCaptures: sources.payloadCaptures, pipeline: live.pipeline,
    agencyRecovery: live.agencyRecovery, lastRollback: sources.lastRollback, saveNotice: playerSaveNotice(extras.saveHealth), castNames,
    firstLines: firstLines(sources.chat), authorMoves: authorMoves(extras), resting: sources.resting,
    emptyReplies: recentEmptyReplies(sources.chat, settings.window), enabled: sources.enabled, sceneTests: authorView ? extras.living?.sceneTests : undefined,
    patternCompletions: authorView ? extras.patterns?.completed : undefined, cueReceipts: authorView ? extras.cues?.receipts : undefined,
    echoLandings: authorView ? extras.echoes?.events : undefined, directorChoices: authorView ? extras.living?.choices : undefined,
  });
};

export const chapterParts = (sources: SnapshotSources, story: NormalizedStory | null, state: EngineState | null) => {
  const { memory } = sources.extras;
  const resting = sources.resting ?? ((text: string) => text);
  const kit = chapterKit();
  const sealed = memory.settings.chapters?.seal === false ? [] : memory.chapters ?? [];
  const records = kit ? kit.restingRecords(sealed, resting) : sealed;
  const chapters = kit?.buildChapterView(story, state?.activeCheckpointId, records) ?? { declared: false, current: null, records: [], ended: storyEnded(records), epilogue: null };
  const origins = new Map(records.map((record) => [record.id, record.playerTitle]));
  const playerThreads = sources.openThreads.length ? currentThreads(withoutExcludedThreads(memory.arcs, memory.derived), state?.checkpointStartedBoundary ?? 0, state?.boundary ?? 0) : [];
  const openThreads = playerThreads.flatMap((text) => {
    const arc = memory.arcs.find((entry) => entry.status === "open" && entry.text === text);
    const shown = resting(text);
    const since = arc?.originChapter && origins.has(arc.originChapter) ? ` (since ${origins.get(arc.originChapter)})` : "";
    return !shown ? [] : [`${shown}${since}${arc && shownDeferred(arc, memory.settings) ? PUT_OFF_LABEL : ""}`];
  });
  const now = chapters.current && !chapters.ended ? [`Now: ${chapters.current.playerTitle}`] : [];
  const chapterLines = chapters.records.length ? [...chapters.records.map((record) => `${record.playerTitle} — ${record.short}`), ...now] : [];
  const fold = kit?.foldPreview(memory, story, sources.promptBlocks.own, sources.chat.length) ?? 0;
  const latest = state ? latestScene(memory.entries, state.lastMessageId, state.checkpointStartedBoundary) : null;
  const shownScene = latest ? resting(latest.text) : "";
  const scene = latest && shownScene !== latest.text ? (shownScene ? { ...latest, text: shownScene } : null) : latest;
  return { chapters, openThreads, chapterLines, fold, scene };
};

const modelCallSlices = (extras: SnapshotSources["extras"]) => ({
  modelCalls: buildModelCalls({
    judgeCalls: extras.judge.calls, audits: extras.extraction.audits, talkDecisions: extras.talk.decisions, curatorPass: extras.stagecraft.lastPass, routed: extras.modelCalls,
  }),
  modelCallRing: extras.modelCalls,
});

type SetupSlices = "secretLeaks" | "secretsHeld" | "thinkingSilent" | "contextOverServer" | "competingScenarios" | "extensionConflicts" | "tunnelVisionBooks" | "tavernOsRewrites"
  | "briefing" | "playerSetup";

const playerSpoke = (chat: readonly unknown[]) => chat.some((row) => isRecord(row) && row.is_user === true && row.is_system !== true);

export const setupWarnings = (sources: SnapshotSources): Pick<RuntimeSnapshot, SetupSlices> => ({
  ...copierWarning({ playing: Boolean(sources.loaded), groupChat: sources.groupChat, secretsHeld: sources.secretsHeld, foreign: sources.promptBlocks.foreign, copiersOn: sources.copiersOn,
    filtered: sources.extras.memory.settings.copierFilter !== false }),
  contextOverServer: sources.contextOverServer ?? null,
  thinkingSilent: Boolean(sources.loaded) && harvestWaitsOnThought(sources.extras.memory.settings) && repliesCarryNoThought(sources.chat),
  competingScenarios: competingScenarios(sources.loaded?.story ?? null, sources.scenarioFrame ?? null),
  extensionConflicts: extensionConflicts(sources.loaded?.story ?? null),
  tunnelVisionBooks: tunnelVision(sources.loaded?.story ?? null),
  tavernOsRewrites: tavernOs(sources.loaded?.story ?? null),
  briefing: briefingState({
    story: sources.loaded?.story ?? null, storyId: sources.loaded?.record?.id ?? null, record: sources.extras.briefing, enabled: sources.extras.ui?.briefing !== false,
    chatOpen: hasOpenChat(), hash: sources.loaded?.record?.hash,
  }),
  playerSetup: playerSetupView({
    story: sources.loaded?.story ?? null, storyId: sources.loaded?.record?.id ?? null, record: sources.extras.playerSetup, persona: personaRead(),
    enabled: sources.extras.ui?.playerSetup !== false, beforeFirstMessage: !playerSpoke(sources.chat),
  }),
});

const questNarrative = (story: NormalizedStory | null, values: Record<string, unknown>, epilogue: string | null) => {
  const reader = valueReader(values);
  const earned = epilogue ? (story?.milestones ?? []).filter((milestone) => milestoneEarned(milestone, reader)) : [];
  return { quests: visibleQuestTitles(story?.quests, reader), milestones: earned.map((milestone) => milestone.title) };
};

export const resolvedThreads = (memory: RuntimeExtras["memory"], resting: (text: string) => string = (text) => text) =>
  withoutExcludedThreads(memory.arcs, memory.derived).filter((arc) => arc.status === "resolved" && !arc.foldedInto).map((arc) => resting(arc.text)).filter(Boolean);

type PresenceGame = { castNames: Record<string, string>; openThreads: string[] };

const presenceSlices = (sources: SnapshotSources, story: NormalizedStory | null, state: EngineState | null, game: PresenceGame) => {
  const storyId = sources.loaded?.record.id;
  const ids = storyId && sources.chatId ? { chatId: sources.chatId, storyId } : null;
  const quality = reconstructQualityRolls(story, ids, sources.boundaryLog, state);
  const { extras } = sources;
  return {
    ...gameSlices({
      story, state, boundaryLog: sources.boundaryLog, checks: extras.checks, observations: extras.observations, resting: sources.resting,
      chat: sources.chat, castNames: game.castNames, authorView: extras.ui.authorView,
      scopeContext: sources.scopeContext, enabled: sources.enabled, threads: { open: game.openThreads, resolved: story ? resolvedThreads(extras.memory, sources.resting) : [] },
      location: sceneLocationOf(story, extras), characters: sources.characters,
    }),
    consoleAuthor: consoleSlice?.(story, state, sources) ?? null,
    lifeAuthor: lifeAuthorSlice(story, state, extras.ui.authorView, extras.agendaProposals, sources.scopeContext, sources.boundaryLog),
    factionsAuthor: factionAuthorSlice(story, state, extras.ui.authorView, sources.boundaryLog, extras.memory.ledger, sources.scopeContext),
    carry: carrySlice(story, extras, state?.boundary ?? 0),
    living: livingSlice({
      story, state, living: extras.living, authorView: extras.ui.authorView, enabled: extras.stagecraft.settings.livingEnabled !== false,
      branching: extras.stagecraft.settings.branchingEnabled !== false,
      epoch: extras.living ? graphEpoch(extras.living) : null,
    }),
    rolls: composeRolls(quality, sources.extras.chance ?? createChance(),
      [...checkRolls(story, extras.checks), ...(extras.ui.authorView ? observationKit()?.rolls(story, extras.observations) ?? [] : [])]),
    repetition: sources.loaded && sources.extras.ui.authorView ? { ...mineRepetition(replyTexts(sources.chat)), byMember: memberRepetitionRows(story, sources.chat) } : null,
    ...(extras.ui.authorView && story ? { sameCharacter: sameCharacterCandidates(nameIndexOf(story), memorySightings(extras.memory), [extras.playerSetup?.name ?? "", "player", "you", "user"]) } : {}),
    presence: buildPresence({
      story, settings: sources.extras.ui.presence, boundaryLog: sources.boundaryLog, plays: sources.plays ?? {}, library: listStoryRecords(),
      cardRecaps: recapCardSections({ story, state, recap: extras.recap, chat: sources.chat }),
    }),
  };
};

const turnOf = (sources: SnapshotSources, checkpointId: string | null) => deriveTurn({
  enabled: Boolean(sources.loaded) && sources.extras.ui.yourMove !== false, generating: sources.generating === true, chat: sources.chat, checkpointId, decisions: sources.extras.talk.decisions,
});

const sceneLocationOf = (story: NormalizedStory | null, extras: RuntimeExtras) =>
  playerLocation(story, confirmedSceneFacts(extras.judge.scene, sceneFieldsInConflict(extras.memory.conflicts))?.location ?? null);

const readingEvidence = (extras: RuntimeExtras) => {
  const evidenceByKey = new Map<string, string>();
  const readerByKey = new Map<string, { reader: "judge" | "llm"; at: string; confidence?: number }>();
  const noteReader = (key: string, reader: "judge" | "llm", at: string, confidence?: number) => {
    const previous = readerByKey.get(key);
    if (!previous || previous.at <= at) readerByKey.set(key, { reader, at, ...(confidence !== undefined ? { confidence } : {}) });
  };
  extras.extraction.audits.forEach((audit) => {
    audit.acceptedDeltas.forEach((entry) => {
      evidenceByKey.set(entry.delta.q, entry.evidence);
      noteReader(entry.delta.q, entry.judge !== undefined ? "judge" : "llm", audit.createdAt, entry.judge);
    });
  });
  (extras.extraction.judgedReads ?? []).forEach((read) => read.deltas.forEach((delta) => noteReader(delta.q, "judge", read.at, delta.confidence)));
  return { evidenceByKey, readerByKey };
};

export function buildRuntimeSnapshot(sources: SnapshotSources): RuntimeSnapshot {
  const { loaded, state, extras } = sources;
  const story = loaded?.story ?? null;
  const { active, lost } = activeOf(story, state);
  const blackboard = state?.blackboard.values ?? {};
  const lastFired = lastFiredTransition(sources.boundaryLog, story, state?.activeCheckpointId);
  const { evidenceByKey, readerByKey } = readingEvidence(extras);
  const pendingDeltas = buildPendingDeltas(sources.pendingWrites, state, playerTurnIds(sources.chat));
  const tension = buildTensionSnapshot(extras.tension.smoothed, sources.expectedTension, agencyFor(active));
  const agency = agencyFor(active);
  const agencyRecovery: AgencyRecovery | null = agencyRecoveryOf(story, state, sources.boundaryLog, extras.extraction.audits, playerTurnIds(sources.chat));
  const { chapters, openThreads, chapterLines, fold, scene } = chapterParts(sources, story, state);
  const extractionHealth = sources.extractionHealth ?? null;
  const pipeline = derivePipelineStatus(extras.extraction, { generating: expansionInFlight(extras.expansion) }, extractionHealth, chapters.ended, active, lost);
  // What the next reply will carry, in ST's own assembly order. The private block is
  // attributed to the member the last talk decision drafted — in a group that is who ST will swap it
  // for — and the scene block reports the tracker's own staleness and last fallback.
  const lastDecision = extras.talk.decisions[extras.talk.decisions.length - 1] ?? null;
  const lastSceneCall = [...extras.judge.calls].reverse().find((call) => call.use.startsWith("scene")) ?? null;
  const cost = promptCost.view();
  const countOf = (value: string) => promptCost.countOf(value);
  const nextTurn = buildNextTurnPreview(sources.promptBlocks.own, {
    draftedMember: lastDecision?.chosenName ?? null,
    scene: extras.judge.scene,
    sceneFallback: lastSceneCall?.fallback ?? null,
    countOf,
    budget: cost.budget, privateBlocks: sources.privateBlocks,
  });
  const nextTurnForeign = buildForeignRows(sources.promptBlocks.foreign, countOf, cost.budget);
  const nextTurnCost = buildNextTurnCost(nextTurn, nextTurnForeign, cost.budget, cost.lastGenerationBudget);
  const voice = personaVoice(loaded);
  const narrative = buildNarrativeStatus({
    storyTitle: story?.title ?? null,
    checkpointName: active ? sceneHeadline({ playerName: active.player_name, chapterTitle: chapters.ended ? null : chapters.current?.playerTitle, storyTitle: story?.title }) : null,
    objective: shownPlayerText(active, state, sources.chat),
    publicIntro: publishedIntro(story),
    lastTransition: playerTransition(story, sources.boundaryLog), latestScene: scene, openThreads,
    canon: inPlayerVoice(sources.canon, voice), chapters: chapterLines.map((line) => inPlayerVoice(line, voice)),
    epilogue: chapters.epilogue, tensionLevel: tension.level,
    pendingCount: playerPendingCount(pendingDeltas),
    pipeline,
    sceneLocation: sceneLocationOf(story, extras),
    // Only when a place WAS known: a tracker that has never answered has nothing to be unsure of.
    sceneUnconfirmed: isSceneStale(extras.judge.scene) && Boolean(extras.judge.scene?.facts.location),
    // A write this chat believes it made and the server has not confirmed. Player
    // wording, because the player is the one who would lose the story.
    saveNotice: playerSaveNotice(extras.saveHealth),
    agencyNotice: agencyRecovery ? REFUSAL_PLAYER_TEXT : null,
    objectiveKind: agency.objective_kind, ...questNarrative(story, blackboard, chapters.epilogue),
    consequences: recapSection({ story, state, recap: extras.recap, chat: sources.chat, callbacks: patternRecapLines(story, extras, state, sources) }),
  });
  const castNames = buildCastNames(story, sources.characters ?? []), inline = inlineView(sources, story, { tension, pipeline, agencyRecovery: Boolean(agencyRecovery) }, castNames);
  const mismatch = loaded ? null : blobMismatch();
  const unreadable = mismatch?.kind === "unreadable" ? mismatch : null;
  return {
    ready: Boolean(loaded),
    busy: busyWork.view(sources.chatId ?? null), replyPending: sources.generating === true,
    features: resolveFeatures(getGlobalSettings(), story, extras.overrides), featureOverrides: extras.overrides ?? {},
    storyDeclares: { commitments: Boolean(story?.life?.members.some((m) => (m.commitments?.length ?? 0) > 0)) },
    storyId: loaded?.record.id ?? null, servedBuild: servedBuildMismatch(),
    storyHash: loaded?.record.hash ?? null,
    storyIdentity: buildStoryIdentity(loaded?.record ?? null, loaded ? findStoryRecord(loaded.record.id) : null, Boolean(loaded && hasPersistedRuntime(loaded.record.id))),
    blobUnreadable: unreadable ? { foundVersion: unreadable.foundVersion, notice: UNREADABLE_NOTICE } : null,
    orphanedLorebooks: orphanedLorebooks(), reapDecisions: reapDecisions(), globalStoryLore: globalStoryLore(), stylesMissing: stylesheetMissing(), stateSize: stateSize(), libraryLost: libraryLost(),
    ...setupWarnings(sources),
    chatIdentity: loaded ? null : readChatIdentity(), storyTitle: story?.title ?? null,
    storyDescription: story?.description ?? null,
    publicStoryIntro: publishedIntro(story),
    imageStory: story?.illustrations ? { checkpoints: story.illustrations.checkpoints === true, scenes: story.illustrations.scenes === true } : null,
    imageHealth: imageHealth(), imageRetired: getGlobalSettings().image.retired, judgeRouteGaps: routeGaps(),
    activeCheckpointId: active?.id ?? null, judgeBreaker: openBreakerOf(extras.judge.calls, Date.now()),
    activeCheckpointName: active?.name ?? null,
    activeObjective: active?.objective ?? null,
    boundary: state?.boundary ?? 0,
    blackboard, gateQualities: gateQualitiesOf(story, active?.id),
    blackboardMeta: Object.fromEntries(Object.keys(blackboard).map((key) => [key, {
      version: state?.blackboard.versions[key] ?? 0,
      latched: state?.blackboard.latched[key] ?? false,
      source: story?.qualityByKey[key]?.source ?? "unknown",
      evidence: evidenceByKey.get(key),
      ...readerFields(readerByKey.get(key)),
    }])),
    checkpoints: story?.checkpoints.map((checkpoint) => ({
      id: checkpoint.id,
      name: checkpoint.name,
      objective: checkpoint.objective,
      active: checkpoint.id === active?.id,
      visited: Boolean(state?.visitedAnchors.includes(checkpoint.id)),
    })) ?? [],
    requirements: extras.requirements,
    validationErrors: sources.validationErrors,
    library: listStoryRecords(),
    status: sources.status, noChat: noChatView(hasOpenChat()), noGroup: loaded ? null : noGroupOf(), dismissedChecks: getGlobalSettings().help.dismissedChecks,
    extraction: extras.extraction,
    expansion: extras.expansion,
    memory: extras.memory, memoryShown: voicedRows(shownMemory(extras.memory, sources.shared, sources.resting), voice),
    chapters,
    promises: promisesSlice(story, extras, blackboard),
    rumorsAuthor: rumorAuthorSlice(story, extras), ...patternSlices(story, extras, state, sources), cuesAuthor: sources.cuesAuthor, echoesAuthor: sources.echoesAuthor, skip: sources.skip,
    pacing: extras.pacing,
    copilot: extras.copilot,
    ui: extras.ui,
    talk: extras.talk,
    stagecraft: extras.stagecraft,
    // What this chat changed in shared host state, and whether it could be put back.
    effects: extras.effects,
    saveHealth: extras.saveHealth,
    scene: extras.judge.scene,
    loreForced: [...extras.judge.calls].reverse().find((call) => call.use === "lore") ?? null,
    judgeMeter: judgeMeterView(extras.judge),
    loreEvidence: loreEvidenceView(story, extras.memory.wiBook?.name ?? null),
    scanGate: scanGateView(), ...loreViews(sources.chatId),
    wiGating: wiGatingStatus(),
    samplerOverlay: samplerOverlay.view(),
    stagecraftScope: curatorLorebooks(story), innerCast: castVoices(story, state?.activeCheckpointId ?? null),
    pendingDeltas,
    convergence: buildConvergenceReadout(story, state),
    tension: { ...tension, engagement: sources.engagement },
    agency,
    agencyRecovery,
    pipeline,
    extractionHealth,
    narrative,
    lastRollback: sources.lastRollback,
    rollbackUnavailable: sources.rollbackUnavailable,
    ...cardSurface(story, state, sources.chatId ?? openChatId(), sources.ledger),
    memoryInjection: sources.memoryInjection ?? null,
    lastFired, driver: sources.driver, activeNudge: sources.activeNudge, payloadCaptures: sources.payloadCaptures,
    nextTurn, authorMoves: authorMoves(extras).slice(-8).reverse(), turn: turnOf(sources, active?.id ?? null),
    chatJump: jumpIndex(sources.chat, sources.fingerprints),
    nextTurnForeign,
    nextTurnCost,
    nextTurnBuckets: promptBuckets.view(nextTurnCost.ownTokens), nextTurnFold: fold,
    roleRoutes: roleHealth.view(),
    lore: extras.lore,
    inline, castNames, inChat: inChatSlice(sources, story, state, castNames),
    ...presenceSlices(sources, story, state, { castNames, openThreads }),
    ...modelCallSlices(extras),
  };
}
