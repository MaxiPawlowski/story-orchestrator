import type { AgencyPolicy, ArcTemplate, EngineHistory, EngineState, NormalizedStory, PrimitiveValue, TensionLevel, ValidationError } from "@engine/index";
import type { JudgeCallRecord, JudgeMeterView, JudgeRuntimeState, SceneReadRecord } from "@judge/index";
import type { ExtractionHealth, ReadLayout, ReconciliationEvent, SharedReadAudit } from "@extraction/index";
import type { ExpansionRuntimeState } from "@generation/index";
import type {
  CastVoice, ConflictPair, ArcEntry, ChapterRecord, ChronicleState, DerivedRecord, EpistemicEntry, InnerBeat, LedgerEntry, LedgerView, MemoryEntry, MemoryInjectionView,
  MemoryStoreState, MemoryTier, Provenance, ScoreWeights,
} from "@memory/index";
import type { ChapterSettings, ChapterView } from "./chapters";
import type { SealSkip } from "@memory/reverse";
import type { CitedCanon } from "@memory/citedCanon";
import type { CuedLine, OnEnterPost } from "./npcReplyRewind";
import type { BriefingRecord, BriefingState } from "./briefing";
import type { PlayerSetupRecord, PlayerSetupView } from "./playerSetup";
import type { ContextOverServer } from "./replyContext";
import type { DeferredOpener } from "./openerDeferral";
import type { DriverContext } from "@copilot/index";
import type { EngagementReading, SteeringHint } from "@pacing/index";
import type { RepetitionReport } from "@stagecraft/index";
import type { JournalRecord } from "./journal";
import type { NarrativeStatus, RollbackNotice, RollbackUnavailable } from "./narrative";
import type { AgencyRecovery } from "./agencyRecovery";
import type { NextTurnContributor, NextTurnCost, NextTurnForeignRow } from "./nextTurn";
import type { ChatJumpIndex } from "./messageJump";
import type { PassProfiles, RoleRoutes } from "./passProfiles";
import type { ReasoningBudget, ReplyEffort } from "@utils/reasoningEffort";
import type { RoleRouteView } from "./roleHealth";
import type { ModelCallRow } from "./modelCalls";
import type { ModelCallRecord } from "./modelCallLog";
import type { PromptBucketState } from "./promptBuckets";
import type { PipelineStatus } from "./pipeline";
import type { OrphanedLorebook, ReapDecision } from "./mirrorReaper";
import type { ExtensionConflict } from "./extensionConflicts";
import type { ImageHealthView } from "./imageHealth";
import type { SpriteLookIssue } from "./spriteLookHealth";
import type { SpriteStageHealth } from "./spriteStageHealth";
import type { SpriteRecipeHealth } from "./spriteRecipeHealth";
import type { NoGroupView } from "./noGroup";
import type { LoreEvidenceView } from "./worldInfoEvidence";
import type { SamplerOverlayView } from "./samplerOverlay";
import type { ScanGateView, WiGatingStatus } from "./worldInfoMode";
import type { MessageFingerprints } from "./fingerprints";
import type { ChatIdentitySnapshot } from "./chatIdentity";
import type { InjectedPromptBlock } from "@services/STAPI";
import type { BLOB_VERSION } from "./persistence";
import type { LoreRuntimeState } from "./loreFired";
import type { InlineView } from "./inlineTimeline";
import type { InlineSettings } from "./settingsModel";
import type { PresenceSettings } from "./displayToggles";
import type { ChanceRuntimeState, RollRecord } from "./rolls";
import type { PresenceView } from "./presence";
import type { EffectsRuntimeState } from "./effectTypes";
import type { ChecksRuntimeState } from "./storyCheckDraws";
import type { AgendaProposalsState } from "./agendaProposals";
import type { RecapRuntimeState } from "./recapPort";
import type { LivingRuntimeState } from "@generation/living/types";
import type { LivingView } from "./livingSnapshot";
import type { GameAuthorView, GameView } from "./gameTypes";
import type { LifeAuthorView } from "./lifeSnapshot";

export interface PayloadCapture {
  at: string;
  boundary: number;
  messageId?: number;
  reason: string;
  blocks: InjectedPromptBlock[];
  folded?: number;
}

export interface StoryLibraryRecord {
  id: string;
  hash: string;
  title: string;
  description: string;
  raw: Record<string, unknown>;
  importedAt: string;
  updatedAt: string;
}

export type LoreSource = "global" | "chat" | "persona" | "character" | "story";

export interface SlotConflict {
  book: string;
  kind: "story-book" | "user-book";
}

export interface RequirementsState {
  ready: boolean;
  missingPersonas: string[];
  missingMembers: string[];
  missingLorebooks: string[];
  absentMembers?: string[];
  absentLorebooks?: string[];
  absentPersonas?: string[];
  /** The story's fixed player name, when the selected persona has another name: `ready` waits for it. */
  missingFixedName?: string | null;
  /** Required members present in the group but muted there: they satisfy nothing, and Repair names them. `ready` is unaffected, so a story cast effect can still unmute them. */
  mutedMembers?: string[];
  /** Which binding ST scans each present book through (author view). */
  satisfiedBy?: Record<string, LoreSource>;
  /** A book bound to some enabled members but not all: the members without it. */
  characterGaps?: Record<string, string[]>;
  /** File mode: the chat slot holds a book that is not this chat's memory mirror, so the mirror cannot bind. */
  slotConflict?: SlotConflict | null;
}

export type { StagecraftRuntimeState, StagecraftSettings, TalkDecisionAudit, TalkRuntimeState } from "./talkStagecraftTypes";
import type { StagecraftRuntimeState, TalkRuntimeState } from "./talkStagecraftTypes";

export interface RuntimeExtras {
  overrides?: import("@engine/featurePolicy").StoryFeatures;
  firedNpcReplies: Record<string, number>;
  firedNpcRepliesAt: Record<string, number[]>;
  onEnterPosts?: OnEnterPost[];
  cuedLines?: CuedLine[];
  speech?: import("./speechLedger").SpeechEvent[];
  chainEnds?: import("./chainEnds").ChainEnd[];
  feedback?: import("./feedback/ledger").FeedbackLedger;
  deferredOpener?: DeferredOpener;
  requirements: RequirementsState;
  lastAppliedCheckpointId: string | null;
  lastSelfInjectionMessageId: number | null;
  extraction: ExtractionRuntimeState;
  expansion: ExpansionRuntimeState;
  memory: MemoryRuntimeState;
  pacing: PacingSettings;
  tension: TensionRuntimeState;
  copilot: CopilotRuntimeSettings;
  ui: UiRuntimeSettings;
  talk: TalkRuntimeState;
  stagecraft: StagecraftRuntimeState;
  /** What this chat's effects did to shared host state, and how to put it back. */
  effects: EffectsRuntimeState;
  saveHealth: SaveHealth;
  judge: JudgeRuntimeState;
  /** Which World Info entries each rendered reply's scans activated, by message. */
  lore: LoreRuntimeState;
  /** NPC reply and talk draws, by message; quality rolls are reconstructed instead. */
  chance?: ChanceRuntimeState;
  checks?: ChecksRuntimeState;
  observations?: import("./observationRecords").ObservationsRuntimeState;
  polish?: import("./polish/ring").PolishRecord[];
  agendaProposals?: AgendaProposalsState;
  recap?: RecapRuntimeState;
  living?: LivingRuntimeState;
  journal: JournalRecord[];
  modelCalls: ModelCallRecord[];
  lastSessionAt: string | null;
  branchedFrom?: BranchOrigin;
  briefing?: BriefingRecord;
  playerSetup?: PlayerSetupRecord;
  updatedAt: string;
}

export interface BranchOrigin {
  chatId: string;
  at: string;
}

export interface CopilotRuntimeSettings { enabled: boolean; ask: boolean; askStarters: boolean; tryLine: boolean; regexLint: boolean; situationRecipes: boolean }

export interface UiRuntimeSettings {
  authorView: boolean;
  announceTransitions: boolean;
  hudEnabled: boolean;
  yourMove?: boolean;
  compactThoughts?: boolean;
  inChat?: import("./displayToggles").ChatElementSettings;
  briefing?: boolean;
  briefingDraft?: boolean;
  playerSetup?: boolean;
  inline: InlineSettings;
  presence?: PresenceSettings;
}

export interface PendingDeltaReadout {
  quality: string;
  value: PrimitiveValue;
  source: string;
  opening?: boolean;
}

export interface MemoryRuntimeSettings {
  enabled: boolean;
  epistemicLedgerCapable: boolean;
  injectionDepths: Record<MemoryTier, number>;
  tierBudgets: Record<MemoryTier, number>;
  tierTokenBudgets: Record<MemoryTier, number>;
  scoreWeights?: ScoreWeights;
  innerBeat?: boolean;
  innerFanOut?: InnerFanOut;
  harvestReasoning?: boolean;
  promises?: boolean;
  witness?: boolean;
  rumors?: boolean;
  patterns?: boolean;
  deferrals?: boolean;
  deferredOutOfPrompt?: boolean;
  historyNotes?: boolean;
  outwardNarration?: boolean;
  memberWorldLine?: boolean;
  placeSceneBreak?: boolean; meanwhileAway?: boolean; placeExpiry?: boolean; toldRetires?: boolean;
  compactionTokens?: boolean; summaryGuard?: boolean; removalHold?: boolean; tellingCheck?: boolean;
  supersedeVerdicts?: boolean; truthAuthority?: boolean;
  placeFold?: boolean;
  recapOutsideWindow?: boolean;
  mentionLedger?: boolean;
  strengthRetention?: boolean; stickyRecall?: boolean;
  retrievalQuery?: boolean;
  neighbourRead?: boolean;
  readKeys?: boolean;
  relationRows?: boolean; socialActs?: boolean;
  copierFilter?: boolean; rowAudience?: boolean; shorterRetry?: boolean; constraintRecall?: boolean;
  durableField?: boolean; focusedPasses?: boolean; permanentFacts?: boolean; cleanContract?: boolean; citedCanon?: boolean; removalEvidence?: boolean;
  chapters?: Partial<ChapterSettings>;
}

export type InnerFanOut = "lead" | "top2";

export interface MemoryBackfillState {
  running: boolean;
  processed: number;
  total: number;
  lastError: string | null;
  stoppedNote?: string | null;
  preparing?: boolean; covered?: string[];
}

export interface CanonSource {
  store: "memory" | "ledger" | "epistemic" | "scene" | "blackboard";
  id: string;
  provenance?: Provenance;
}

export * from "./effectTypes";

// Whether the chat's own state actually reached the server, which
// `saveMetadata` cannot say: it catches its own errors and returns normally.
export type SaveOutcome = "applied" | "unconfirmed" | "unsaved";

export interface SaveHealth {
  lastAppliedBoundary: number | null;
  pendingBoundary: number | null;
  /** The verdict of the LAST save. `unsaved` is the one that is evidence of a lost write — a read-back
   *  that could not say anything is `unconfirmed`, which is a different finding and must not refuse a
   * caller's work (the conflict queue reads this to decide whether an author's decision was written). */
  lastOutcome: SaveOutcome | null;
  consecutiveFailures: number;
  lastReason: string | null;
  lastFailureAt: string | null;
  lastStatus?: number | null;
}

export interface CanonState {
  text: string;
  inputHash: string;
  updatedAt: string;
  checkpointId?: string;
  /** A decided conflict or a rollback changed what this text was built from, so it is
   *  held out of play until the next pass re-derives it. */
  stale?: boolean;
  /** What the text was built from, with each input's envelope AT THE TIME it was read; a cited canon also names the rows of each statement. */
  sources?: CanonSource[]; cited?: CitedCanon;
}

export interface MemoryMirrorBook {
  name: string;
  chatId: string;
}

export const VERIFY_DROP_LIMIT = 20;

export interface VerifyDrop {
  entry: MemoryEntry;
  p: number;
  at: string;
  model: string | null;
}

export interface MemoryRuntimeState extends MemoryStoreState {
  settings: MemoryRuntimeSettings;
  backfill: MemoryBackfillState | null;
  sceneCount: number;
  shortTermSummaryEnd: number;
  wiWrites: Record<string, string>;
  wiBook: MemoryMirrorBook | null;
  arcs: ArcEntry[];
  epistemic: EpistemicEntry[];
  ledger: LedgerEntry[];
  canon: CanonState | null;
  canonDraft?: (CanonState & { messageId: number }) | null;
  verifyDrops: VerifyDrop[];
  /** Every artifact a pass derived here, with the rows it was built from and the rows
   *  it took away, so a rollback past its input can drop it and restore what it removed. */
  derived: DerivedRecord[];
  /** Disagreements between two stores, waiting for the author. Both sides are marked
   *  `conflicted` while they sit here, so neither steers a reply. */
  conflicts: ConflictPair[];
  /** Conflict keys the author already decided, so a resolved pair does not re-queue on the next
   *  pass. */
  resolvedConflicts: string[];
  /** Pinned rows the injection budget could not fit, so the author is told
   *  instead of losing them quietly. */
  pinnedOverflow: number;
  /** The first message this story's play covers in this chat: the player's last message when it
   *  started, or 0 before the player spoke. The first scene summary starts here; earlier history is the backlog's. */
  storyStart: number;
  innerBeats?: InnerBeat[];
  chapters?: ChapterRecord[];
  chronicle?: ChronicleState;
  chapterSealSkip?: SealSkip | null;
  updatedAt: string;
}

export interface PacingSettings {
  alpha: number;
  shapeOverride: ArcTemplate | null;
  hintEnabled: boolean;
}

export interface TensionHistoryRow {
  messageId: number;
  level: TensionLevel;
  smoothed: number;
}

export interface TensionRuntimeState {
  levels: TensionLevel[];
  smoothed: number | null;
  /** The committed level per reply that moved it, so a timeline can place pacing under its message. */
  history: TensionHistoryRow[];
}

export interface ExtractionRuntimeSettings {
  enabled: boolean;
  profileId: string | null;
  fallbackProfileId?: string | null;
  /** Install-wide per-role profiles; an unset role uses `profileId`. */
  profiles?: PassProfiles;
  routes?: RoleRoutes;
  reasoningBudget?: ReasoningBudget;
  replyEffort?: ReplyEffort;
  cadence: number;
  stabilityLag: number;
  readLayout?: ReadLayout;
  promiseAddressee?: boolean;
}

export interface ExtractionRuntimeState {
  cardScopeCursor?: number;
  scopeReads?: number;
  settings: ExtractionRuntimeSettings;
  audits: SharedReadAudit[];
  reconciliationEvents: ReconciliationEvent[];
  lastReadBoundary: number;
  scheduler: { queueDepth: number; inFlight: boolean; lastError: string | null; rereadReason?: string | null; inFlightSince?: number | null; yielding?: boolean };
  judgedReads: JudgedReadRecord[];
  places?: import("./scenePlace").PlaceTrack;
}

export const JUDGED_READ_LIMIT = 20;

export interface JudgedReadRecord {
  at: string;
  boundary: number;
  kind: "typed" | "stall";
  window: { from: number; to: number };
  answered: string[];
  deltas: Array<{ q: string; v: PrimitiveValue; confidence: number }>;
  model: string | null;
  note?: string;
  fallback?: string;
}

export interface PersistedStoryRuntime {
  storyId: string;
  storyTitle: string;
  pinnedStory: Record<string, unknown>;
  contentHashAtLoad: string;
  engineState: EngineState;
  // The bounded boundary log and the floor it reaches.
  engineHistory: EngineHistory;
  extras: RuntimeExtras;
  // Absent when the capture had nothing to fingerprint; absent reads as unknown, never a mismatch.
  fingerprints?: MessageFingerprints;
}

export interface StoryOrchestratorMetadataBlob {
  version: typeof BLOB_VERSION;
  /**
   * The chat this blob belongs to.
   *
   * `chat_metadata` is handed to us by SillyTavern, and the host swaps it when the chat changes.
   * Without a stamp there is no way to tell a blob that belongs here from one the host has just
   * swapped in or out from under a read. A stored blob without one is unreadable.
   */
  chatId: string;
  // `chat_metadata.integrity` at the last own save. Advisory: it only tells a branch from a
  // foreign blob, and a same-chat reload from a switch.
  integrity?: string | null;
  selectedStoryId: string | null;
  stories: Record<string, import("./blobPack").StoredStoryRuntime>;
}

export interface ConvergenceReadout {
  anchorId: string;
  anchorName: string;
  progress: number;
  threshold: number;
  reached: boolean;
  visited: boolean;
}

export interface StoryIdentity {
  id: string | null;
  pinned: boolean;
  drifted: boolean;
}

/** The gate advance that moved this chat into the checkpoint it stands on, for the author's recovery. */
export interface LastFiredTransition {
  from: string;
  to: string;
  /** The gate qualities that opened it; a step-back resets these so it cannot re-fire. */
  keys: string[];
  checkpointName: string;
}

export interface RuntimeSnapshot {
  busy?: import("./busy").BusyJob[]; replyPending?: boolean;
  features?: import("./featureResolve").ResolvedFeatures;
  featureOverrides?: import("@engine/featurePolicy").StoryFeatures;
  storyDeclares?: { commitments: boolean };
  ready: boolean;
  storyId: string | null;
  storyHash: string | null;
  storyIdentity: StoryIdentity;
  blobUnreadable?: { foundVersion: number | string | null; notice: string } | null;
  /** Mirror books of deleted chats this session did not delete (session-scoped). */
  orphanedLorebooks?: OrphanedLorebook[];
  /** What the reaper decided for deleted chats this session, each naming its chat; never in a chat's journal. */
  reapDecisions?: ReapDecision[];
  /** Set while no story is loaded and the chat holds a branch's or another chat's state. */
  chatIdentity?: ChatIdentitySnapshot | null;
  storyTitle: string | null;
  storyDescription: string | null;
  publicStoryIntro?: string | null;
  imageStory?: { checkpoints: boolean; scenes: boolean } | null;
  /** What the image service can currently do, published by the image director for the Repair checks. */
  imageHealth?: ImageHealthView | null;
  /** Install image choices that named a retired model and now use the default. */
  imageRetired?: Array<{ where: string; was: string }>;
  /** Judge uses routed to a provider with no passed calibration for them: refused as `uncalibrated` at call time. */
  judgeRouteGaps?: import("@judge/index").JudgeRouteGap[]; judgeBreaker?: import("@judge/index").JudgeBreakerState;
  spriteLookIssues?: SpriteLookIssue[];
  spriteStage?: SpriteStageHealth;
  spriteRecipe?: SpriteRecipeHealth | null; staleArtwork?: string[];
  activeCheckpointId: string | null;
  activeCheckpointName: string | null;
  activeObjective: string | null;
  boundary: number;
  blackboard: Record<string, PrimitiveValue>;
  blackboardMeta: Record<string, { version: number; latched: boolean; source: string; evidence?: string; reader?: "judge" | "llm"; confidence?: number }>;
  checkpoints: Array<{ id: string; name: string; objective: string; active: boolean; visited: boolean }>;
  requirements: RequirementsState;
  validationErrors: ValidationError[];
  library: StoryLibraryRecord[];
  status: string;
  noChat?: { notice: string } | null;
  noGroup?: NoGroupView | null;
  dismissedChecks?: string[];
  extraction: ExtractionRuntimeState;
  expansion: ExpansionRuntimeState;
  memory: MemoryRuntimeState;
  memoryShown?: MemoryEntry[];
  chapters?: ChapterView;
  pacing: PacingSettings;
  copilot: CopilotRuntimeSettings;
  ui: UiRuntimeSettings;
  talk: TalkRuntimeState;
  stagecraft: StagecraftRuntimeState;
  effects: EffectsRuntimeState;
  saveHealth: SaveHealth;
  scene: SceneReadRecord | null;
  loreForced: JudgeCallRecord | null;
  /** This chat's judge spend, monotonic and exempt from rollback. */
  judgeMeter: JudgeMeterView;
  /** What the last loud generation's scans activated, and books a foreign filter hid. */
  loreEvidence?: LoreEvidenceView;
  /** Spike (author only): the last gated scan, per gated entry; null unless scan gating is active. */
  scanGate?: ScanGateView | null;
  loreWeightedGroups?: string[];
  /** Cast members whose card example dialogue the last loud Text Completion prompt left out (author only). */
  exampleDrops?: string[];
  loreBudget?: import("./loreBudget").LoreBudgetView;
  /** Lorebook gating mode, ledger summary and drift (install-wide). */
  wiGating?: WiGatingStatus | null;
  globalStoryLore?: string[];
  stylesMissing?: boolean; servedBuild?: import("./servedBuild").BuildMismatch | null;
  stateSize?: import("./stateSizeCore").StateSize | null;
  libraryLost?: import("./libraryIndexCore").LibraryLost | null;
  /** Other extensions switched on in a way that works against the playing story (empty with no story). */
  extensionConflicts?: ExtensionConflict[];
  tunnelVisionBooks?: import("./tunnelVision").TunnelVisionBook[];
  tavernOsRewrites?: boolean;
  /** Transcript copiers switched on while a group plays a story, held secret or not: the player alert must not reveal that one is held. */
  secretLeaks?: string[];
  /** Author only: a `[hiding]`/`[unaware]` secret is held right now. Never read by player copy. */
  secretsHeld?: boolean;
  thinkingSilent?: boolean;
  /** The reply connection asks for more context than its llama.cpp server serves. */
  contextOverServer?: ContextOverServer | null;
  competingScenarios?: string[];
  briefing?: BriefingState | null;
  playerSetup?: PlayerSetupView | null;
  /** The sampler overlay this checkpoint put on its replies, or null. */
  samplerOverlay?: SamplerOverlayView | null;
  // The story's authored curator allowlist, so the review panel can say what is in scope without
  // reading the story record itself.
  stagecraftScope: string[];
  innerCast?: CastVoice[];
  pendingDeltas: PendingDeltaReadout[];
  gateQualities?: string[];
  convergence: ConvergenceReadout[];
  tension: {
    level: TensionLevel | null;
    smoothed: number | null;
    expected: number | null;
    hint: SteeringHint | null; engagement?: EngagementReading | null;
  };
  /** The agency policy in effect for the active checkpoint, defaults included, so
   *  the drawer's author view can show what steering is being told to respect. */
  agency: AgencyPolicy;
  /** The player has refused the prepared route twice over, and the author is owed
   *  a move. Null when play is moving normally. */
  agencyRecovery: AgencyRecovery | null;
  pipeline: PipelineStatus;
  extractionHealth?: ExtractionHealth | null;
  narrative: NarrativeStatus;
  lastRollback: RollbackNotice | null;
  /** Display names keyed by avatar file, avatar stem and roster id, for player-facing cast lines. */
  castNames?: Record<string, string>;
  sameCharacter?: string[];
  rollbackUnavailable: RollbackUnavailable | null;
  ledger: LedgerView[];
  /** Each memory row's fate and each tier's trim, from the last injection (author view, in memory only). */
  memoryInjection: MemoryInjectionView | null;
  lastFired: LastFiredTransition | null;
  driver: DriverContext | null;
  activeNudge: string | null;
  payloadCaptures: PayloadCapture[];
  /** What the next reply will receive, one row per injected block. */
  nextTurn: NextTurnContributor[];
  turn?: import("./yourMove").TurnView;
  authorMoves?: JournalRecord[];
  /** Other extensions' blocks beside ours, read-only and never persisted. */
  nextTurnForeign: NextTurnForeignRow[];
  /** The story blocks' tokens as a share of the main API's prompt budget. */
  nextTurnCost: NextTurnCost;
  /** Which cited messages still read as a boundary fingerprinted them. */
  chatJump: ChatJumpIndex;
  /** Which profile each family of passes asks, and whether it answers. */
  roleRoutes?: RoleRouteView[];
  modelCalls?: ModelCallRow[];
  modelCallRing?: ModelCallRecord[];
  nextTurnBuckets?: PromptBucketState;
  nextTurnFold?: number;
  /** World Info activations persisted per rendered reply. */
  lore: LoreRuntimeState;
  /** The inline timeline: every item anchored under the message it is about, before the level filter. */
  inline: InlineView;
  inChat?: import("./inChatTypes").InChatView | null;
  /** One roll store: quality rolls reconstructed from the seed, NPC and talk draws from the ring. Author-only surfaces. */
  rolls?: RollRecord[];
  presence?: PresenceView;
  /** The repetition miner over the latest reply and five earlier ones; Author view only, null otherwise. */
  repetition?: (RepetitionReport & { byMember?: import("./deliveryPort").MemberRepetitionRow[] }) | null;
  game?: GameView | null;
  gameAuthor?: GameAuthorView | null;
  lifeAuthor?: LifeAuthorView | null;
  living?: LivingView | null;
  consoleAuthor?: import("./authorConsole").ConsoleAuthorView | null;
}

export interface LoadedStory {
  record: StoryLibraryRecord;
  story: NormalizedStory;
}
