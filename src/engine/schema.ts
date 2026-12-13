import type { Milestone, QualityDisplay, Quest, StoryCheck, StoryWidget } from "./gameSchema";
import type { Agenda, MoodDecl, QualityStepRule, RelationshipDecl, ScheduleEntry, StoryClock, StoryLife } from "./lifeSchema";

export * from "./gameSchema";
export * from "./lifeSchema"; export * from "./factionSchema";

export const QUALITY_TYPES = ["int", "float", "bool", "enum", "string"] as const;
export const QUALITY_SOURCES = ["code", "extractor"] as const;
export const EVIDENCE_FROM = ["any", "world", "party"] as const;
export const GATE_OPERATORS = ["==", "!=", ">=", "<=", ">", "<", "in"] as const;
export const TENSION_LEVELS = ["calm", "stirring", "tense", "critical", "peak"] as const;
export const GENERATED_CHECKPOINT_PREFIX = "gen_";
// A latching enum freezes on the first read, so a value meaning "not set yet"
// freezes the quality on it forever. The unset state is the absence of a value; listing one of these
// as an option makes the first read a decision nobody made.
export const PLACEHOLDER_ENUM_VALUES = ["undecided", "none", "pending", "unset", "tbd"] as const;
export const ARC_TEMPLATE_NAMES = ["rising", "fall_recovery", "three_act"] as const;
export const TENSION_CURRENT_KEY = "tension_current";
export const TENSION_FRESH_MESSAGES = 3;
export const NPC_REPLY_TRIGGERS = ["onEnter", "afterSpeak", "sceneBreak"] as const;
export const NPC_REPLY_KINDS = ["scripted", "llm"] as const;

export type QualityType = typeof QUALITY_TYPES[number];
export type QualitySource = typeof QUALITY_SOURCES[number];
export type GateOperator = typeof GATE_OPERATORS[number];
export type TensionLevel = typeof TENSION_LEVELS[number];
export type ArcTemplateName = typeof ARC_TEMPLATE_NAMES[number];
export interface ArcTemplatePoints {
  points: Array<{ at: number; tension: number }>;
}
export type ArcTemplate = ArcTemplateName | ArcTemplatePoints;
export type NpcReplyTrigger = typeof NPC_REPLY_TRIGGERS[number];
export type NpcReplyKind = typeof NPC_REPLY_KINDS[number];
export type PrimitiveValue = string | number | boolean;

export interface QualityScopeHint {
  from?: string;
  until?: string;
}

export interface QualityLedgerBinding {
  entity: string;
  field: string;
}

// How a quality opts in to the judged typed read (never inferred).
export type QualityReadAs = "choice" | "stated" | "rating";

export interface QualityCriterion {
  what: string;
  not_for?: string;
  examples?: string[];
}

export interface QualityRatingLevel {
  value: number;
  label: string;
}

export type QualityCriteria = Record<string, string | QualityCriterion> | { levels: QualityRatingLevel[] };

export const ROLL_TYPES = ["bool", "int"] as const;

export interface QualityRoll {
  sides: number;
  target: number;
}

export interface Quality {
  key: string;
  type: QualityType;
  values?: string[];
  player_labels?: Record<string, string>;
  source: QualitySource;
  latching?: boolean;
  monotonic?: boolean;
  rubric: string;
  scope_hint?: QualityScopeHint;
  ledger_binding?: QualityLedgerBinding;
  read_as?: QualityReadAs;
  criteria?: QualityCriteria;
  evidence_from?: EvidenceFrom;
  /**
   * A regex an extractor delta's quoted evidence must match before it may set this quality. It marks
   * a value whose whole meaning is that something was COMMITTED to (taking a posting, swearing an
   * oath): a latching gate read from a scene aside otherwise advances the story on a model mistake.
   * Absent means any evidence is accepted, as before. A map (enum or bool qualities) guards only the
   * values it names, each with its own pattern; a value it leaves out is unguarded.
   */
  commit_evidence?: string | Record<string, string>;
  roll?: QualityRoll;
  display?: QualityDisplay;
  step_rule?: QualityStepRule; range?: [number, number];
  player_action?: Record<string, string>;
}

export type EvidenceFrom = typeof EVIDENCE_FROM[number];

export const PARTY_LOCATION_KEY = "location";

export const readsWorldEvidence = (quality: Pick<Quality, "evidence_from">): boolean => quality.evidence_from === "world" || quality.evidence_from === "party";

export const movesParty = (quality: Pick<Quality, "key" | "evidence_from">): boolean =>
  quality.evidence_from === "party" || (quality.evidence_from === "world" && quality.key === PARTY_LOCATION_KEY);

export type GateNode = GateLeaf | GateAll | GateAny | GateNot;

export interface GateLeaf {
  q: string;
  op: GateOperator;
  v: PrimitiveValue | PrimitiveValue[];
}

export interface GateAll {
  all: GateNode[];
}

export interface GateAny {
  any: GateNode[];
}

export interface GateNot {
  not: GateNode;
}

export type { BackdropDefaults, BackdropEffect, BackdropLayerEntry } from "./backdropSchema";
import type { BackdropDefaults, BackdropEffect } from "./backdropSchema";
export type { PoseEntry, PoseTag, PosePoint, StoryPoses, MemberSprites, StageMember, StoryStage, CardLayer, CardFieldBinding, CardBinding } from "./poseSchema";
import type { StoryPoses, MemberSprites, StoryStage, CardFieldBinding, CardBinding } from "./poseSchema";

export interface CheckpointEffects {
  stage?: StoryStage;
  author_note?: unknown;
  preset?: unknown;
  world_info?: unknown;
  cast_changes?: unknown;
  npc_replies?: NpcReplyEffect[];
  background?: BackgroundEffect;
  transition?: TransitionEffect;
  reasoning?: CheckpointReasoning;
  scenario?: string | null;
  card?: Record<string, Record<string, string>>;
  illustrations?: CheckpointIllustrations;
  backdrop?: BackdropEffect;
}

export const ILLUSTRATION_PURPOSES = ["scene", "character", "portrait", "user", "background", "free"] as const;
export type IllustrationPurpose = (typeof ILLUSTRATION_PURPOSES)[number];
export type WorkflowMap = Partial<Record<IllustrationPurpose, string>>;

export interface BundledWorkflow {
  graph: Record<string, unknown>;
  sha256: string;
}

export interface CheckpointIllustrations {
  workflows?: WorkflowMap;
}

export const CHECKPOINT_REASONING = ["off", "low", "medium", "high"] as const;

export type CheckpointReasoning = (typeof CHECKPOINT_REASONING)[number];

export const TRANSITION_EFFECT_KINDS = ["dissolve", "fade", "wipe", "iris", "cut"] as const;
export type TransitionEffectKind = (typeof TRANSITION_EFFECT_KINDS)[number];
export const TRANSITION_EFFECT_MAX_MS = 5000;
export const TRANSITION_EFFECT_COLOR = "#000000";

export interface TransitionEffect {
  kind: TransitionEffectKind;
  ms?: number;
  color?: string;
}

export interface BackgroundEffect {
  name: string; prompt?: string;
}

export interface NpcReplyEffect {
  trigger: NpcReplyTrigger;
  member: string;
  kind: NpcReplyKind;
  new_chat_only?: boolean;
  text?: string;
  instruction?: string;
  ask_player?: boolean;
  maxTriggers?: number;
  probability?: number;
  after_member?: string;
  enabled?: boolean;
  id?: string;
  once_per?: NpcReplyScope;
  cooldown_player_turns?: number;
}

export {
  TALK_CHAIN_MAX_CAP, TALK_CHAIN_MAX_DEFAULT, TALK_PROFILES, TALK_BUDGET_CAP, TALK_ATTEMPTS_CAP, TALK_TURNS_CAP, TALK_LEAD_WORDS_MIN, TALK_LEAD_WORDS_MAX, TALK_LEAD_RUN_CAP, NPC_REPLY_SCOPES,
} from "./talkSchema";
export type {
  TalkControl, TalkControlChain, TalkControlDirector, TalkControlSpeaker, TalkProfileName, TalkBudget, TalkSpotlight, TalkAddressPlayer, TalkReaction, StoryTalkDefaults, NpcReplyScope,
} from "./talkSchema";
import type { NpcReplyScope, StoryTalkDefaults, TalkControl } from "./talkSchema";

// Which objectives are the world pressing on the player and which need the
// player's own act, and whether narration may write the player's decisions. Optional per checkpoint;
// the DEFAULTS are the policy, not "absent = today's phrasing" (spec addendum §Agency).
export type ObjectiveKind = "world_pressure" | "player_action";

export interface AgencyPolicy {
  protect_player_choice: boolean;
  never_narrate_player_action: boolean;
  objective_kind: ObjectiveKind;
  /** Optional: the checkpoint to fall back to when the player refuses the prepared route. */
  alternate?: string;
  player_attempts_only?: boolean; skip?: boolean; decisive_act?: "player" | "any";
}

export interface Checkpoint {
  id: string;
  name: string;
  objective: string;
  player_name?: string;
  player_text?: string;
  type: "anchor" | "intermediate";
  start?: boolean;
  state_snapshot?: Record<string, PrimitiveValue>;
  tension_target?: TensionLevel;
  target_turn_length?: number;
  min_turns?: number;
  leads?: string[];
  stuck_after?: number;
  approach_lore?: Array<{ lorebook: string; comments: string[] }>; discoveries?: string[];
  effects?: CheckpointEffects;
  talk_control?: TalkControl;
  agency?: Partial<AgencyPolicy>;
  guidance?: string | MemberGuidance;
  convergence_threshold?: number;
  motives?: Record<string, string>;
  chapter?: string;
  illustrate?: false;
  stretch?: CheckpointStretch;
  checks?: StoryCheck[];
}

export const STRETCH_MODES = ["open"] as const;
export const STRETCH_PACES = ["brief", "unhurried", "long"] as const;
export const STRETCH_OFFERS = ["encounters"] as const;
export type StretchMode = typeof STRETCH_MODES[number];
export type StretchPace = typeof STRETCH_PACES[number];
export type StretchOffer = typeof STRETCH_OFFERS[number];

export interface CheckpointStretch {
  mode: StretchMode;
  pace: StretchPace;
  pull_after: number;
  max_turns?: number;
  offer?: StretchOffer[];
  arrive_when?: GateNode;
}

export interface MemberGuidance {
  all?: string;
  members: Record<string, string>;
}

export const CHAPTER_KINDS = ["chapter", "interlude"] as const;
export type ChapterKind = typeof CHAPTER_KINDS[number];
export const OPEN_THREAD_POLICIES = ["carry", "close", "decide"] as const;
export type OpenThreadPolicy = typeof OPEN_THREAD_POLICIES[number];
export const RECORD_STYLES = ["prose", "chronicle"] as const;
export type RecordStyle = typeof RECORD_STYLES[number];

export interface ChapterSealPolicy {
  open_threads?: OpenThreadPolicy;
  keep_tail?: number;
  fold_messages?: boolean;
  record_style?: RecordStyle;
}

export interface Chapter {
  id: string;
  title: string;
  player_title?: string;
  kind?: ChapterKind;
  seal?: ChapterSealPolicy;
  final?: boolean;
  illustrations?: IllustrationLook;
  briefing?: StoryBriefing;
}

export const STORY_SO_FAR_MODES = ["block", "macro", "off"] as const;
export type StorySoFarMode = typeof STORY_SO_FAR_MODES[number];

export interface StoryMemoryOptions {
  story_so_far?: StorySoFarMode;
}

export interface TransitionEffects {
  progress?: { anchor: string; amount: number };
  time?: import("./lifeSchema").TimeEffect;
}

export interface Transition {
  from: string;
  to: string;
  gate: GateNode;
  priority: number;
  effects?: TransitionEffects;
  extractor_trigger?: string;
  extraction_hint?: string;
  check?: StoryCheck;
  recap?: import("./gameSchema").RecapText;
  recap_when?: GateNode;
  urgent?: boolean;
}

export const ROSTER_VIEWS = ["own", "omniscient"] as const;
export type RosterView = (typeof ROSTER_VIEWS)[number];

export interface RosterMember {
  id: string;
  name?: string;
  role?: string;
  drive?: string;
  view?: RosterView;
  aliases?: string[];
  card?: CardBinding;
  sprites?: MemberSprites;
  relationships?: RelationshipDecl[];
  mood?: MoodDecl; polish?: import("./deliverySchema").RosterPolish; cues?: import("./cueSchema").MemberCue[]; topics?: import("./cueSchema").MemberTopic[];
  agenda?: Agenda[];
  schedule?: ScheduleEntry[]; factions?: string[]; commitments?: import("./lifeSchema").Commitment[];
}

export { PLAYER_NAME_MODES, PLAYER_ROLE_MAX_CHARS, PLAYER_SUMMARY_MAX_CHARS, PLAYER_ASSUMES_MAX,
  PLAYER_ASSUME_MAX_CHARS, PLAYER_DESCRIPTION_MAX_CHARS, PLAYER_NAME_MAX_CHARS } from "./playerSchema";
export type { PlayerNameMode, PlayerName, StoryPlayer } from "./playerSchema";
import type { StoryPlayer } from "./playerSchema";

export type CardFieldIndex = Record<string, { owner: string; field: string; visual: boolean; layer?: CardFieldBinding["layer"]; rebase?: boolean; region?: CardFieldBinding["region"] }>;

export interface ScaffoldingBeat {
  objective: string;
  gate?: GateNode;
  state_snapshot?: Record<string, PrimitiveValue>;
  tension_target?: TensionLevel;
  guidance?: string;
  outcomes: ScaffoldingOutcome[];
}

export interface ScaffoldingDelta {
  q: string;
  v: PrimitiveValue;
}

export interface ScaffoldingOutcome {
  label: string;
  gate: GateNode;
  deltas?: ScaffoldingDelta[];
  progress?: {
    anchor: string;
    amount: number;
  };
}

export interface Scaffolding {
  beats: ScaffoldingBeat[];
  basis: Record<string, PrimitiveValue>;
  needs_review?: boolean;
}

export interface ArcBridge {
  arcMatch: string;
  anchor: string;
  amount: number;
}

// What a story needs from the install before it can run. One vocabulary: any other key is a
// validation error.
export interface StoryRequirements {
  personas?: string[];
  members?: string[];
  lorebooks?: string[];
  place_lore?: import("./loreBindingSchema").PlaceLore; people_lore?: import("./loreBindingSchema").LoreBindings;
}

export const STAGECRAFT_CREATE_CAP_DEFAULT = 5;
export const STAGECRAFT_CREATE_CAP_MAX = 20;

export interface StoryStagecraft {
  lorebooks: string[];
  exclude?: StagecraftExclusion[];
  createCap?: number;
}

export interface StagecraftExclusion {
  lorebook: string;
  comments: string[];
}

export interface IllustrationLook {
  style?: string;
  appearances?: Record<string, string>;
}

export type { VisualPackRef, StoryVisualPacks } from "./visualPackSchema";
import type { StoryVisualPacks } from "./visualPackSchema";
export interface StoryIllustrations extends IllustrationLook {
  checkpoints?: boolean;
  scenes?: boolean;
  workflows?: WorkflowMap;
  bundle?: Record<string, BundledWorkflow>;
  packs?: StoryVisualPacks;
}

// The scene read's vocabulary. The judge can only select, so a location is asked only
// when the story lists places (here, or as the values of an enum quality keyed `location`).
export interface StorySceneRead {
  locations?: string[];
  times?: string[];
  inject?: boolean;
}

// Which lorebooks lore-select may judge and force for one generation. Authored, never
// inferred: entry text leaves the machine.
export interface StoryLoreSelect {
  lorebooks: string[];
  top_k?: number; min_p?: number;
  exclusive?: boolean;
  position?: "authored" | "depth";
}

export const BRIEFING_MAX_SECTIONS = 6;
export const BRIEFING_SECTION_MAX_CHARS = 1200;
export const BRIEFING_HEADING_MAX_CHARS = 80;
export const BRIEFING_LINE_MAX_CHARS = 240;
export const BRIEFING_LABEL_MAX_CHARS = 40;

export interface BriefingSection {
  heading: string;
  text: string;
}

export interface StoryBriefing {
  title?: string;
  image?: string;
  sections: BriefingSection[];
  tone?: string;
  start_label?: string;
}

export const STORY_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

// The id is the story's identity: derived from the title until the author fixes it, and the library
// keys by it forever after (spec addendum §Story identity). The Studio and an id-less import share it.
export const slugifyStoryId = (title: string): string =>
  title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z0-9]+|-+$/g, "").slice(0, 64) || "story";

// What the narrator is held to, story-level only. Sent to the judge only when
// judge.uses.houseRules is on; absent means no rules (today).
export const HOUSE_RULES_MAX = 8;
export const HOUSE_RULE_MAX_CHARS = 240;

export interface Story {
  features?: import("./featurePolicy").StoryFeatures;
  id?: string;
  title: string;
  description: string;
  player_intro?: string;
  player?: StoryPlayer;
  briefing?: StoryBriefing;
  reasoning?: CheckpointReasoning;
  illustrations?: StoryIllustrations;
  poses?: StoryPoses;
  qualities: Quality[];
  checkpoints: Checkpoint[];
  transitions: Transition[];
  roster: RosterMember[];
  arc_template?: ArcTemplate;
  arc_bridges?: ArcBridge[];
  requirements?: StoryRequirements;
  stagecraft?: StoryStagecraft;
  scene_read?: StorySceneRead;
  lore_select?: StoryLoreSelect;
  house_rules?: string[]; place_backgrounds?: Record<string, BackgroundEffect>;
  scaffolding?: Record<string, Scaffolding>;
  objective_block?: "auto" | "off";
  display?: StoryDisplay;
  chapters?: Chapter[];
  memory?: StoryMemoryOptions;
  kind?: StoryKind;
  quests?: Quest[];
  milestones?: Milestone[];
  widgets?: StoryWidget[];
  codex?: import("./codexSchema").StoryCodex; observations?: import("./observationSchema").Observation[];
  clock?: StoryClock; calendar?: import("./lifeSchema").CalendarInput;
  living?: StoryLiving; factions?: import("./factionSchema").Faction[]; norms?: import("./cueSchema").StoryNorm[];
  talk_defaults?: StoryTalkDefaults; backdrop_defaults?: BackdropDefaults;
  lore_while?: import("./loreWhileSchema").LoreWhile[];
}

export const LIVING_PREFIX = "liv_";
export const LIVING_OPENING_ID = "liv_open";
export const LIVING_AUTONOMY = ["suggest", "auto"] as const;
export type LivingAutonomy = (typeof LIVING_AUTONOMY)[number];
export const LIVING_ENDING_MODES = ["open", "director-proposes"] as const;
export type LivingEndingMode = (typeof LIVING_ENDING_MODES)[number];
export type LivingEnding = LivingEndingMode | { when: GateNode };
export const LIVING_HORIZON_MAX = 3;
export const LIVING_CHAPTER_SIZE_MAX = 12;
export const LIVING_PREMISE_MAX_CHARS = 2000;
export const LIVING_TONE_MAX_CHARS = 200;
export const LIVING_OPENING_MAX_CHARS = 600;
export const LIVING_MAX_NAME_CHARS = 60;
export const LIVING_MAX_OBJECTIVE_CHARS = 400;
export const DEFAULT_LIVING_CHAPTER_SIZE: [number, number] = [3, 5];

export interface StoryLiving {
  premise: string;
  tone?: string;
  cast?: string[];
  horizon?: number;
  chapter_size?: [number, number];
  ending?: LivingEnding;
  autonomy?: LivingAutonomy;
  authored_until?: string;
  opening?: string;
  scene_test?: { chaos: { from: "tension" }; min_gap?: number };
}

export const isLivingId = (id: string): boolean => id.startsWith(LIVING_PREFIX);

export const STORY_KINDS = ["saga", "story"] as const;
export type StoryKind = typeof STORY_KINDS[number];

export const STORY_DISPLAY_TOGGLES = ["continue_list", "group_card", "chapter_card", "wand", "roll_chips", "suggestions", "journal", "stat_sheet", "widgets", "motion", "codex",
  "standing", "observations"] as const;
export type StoryDisplayToggle = typeof STORY_DISPLAY_TOGGLES[number];

export interface StoryDisplay extends Partial<Record<StoryDisplayToggle, boolean>> {
  lore_names_public?: boolean;
}

export interface NormalizedTransition extends Transition {
  declarationIndex: number;
}

export interface NormalizedStory extends Story {
  startCheckpointId: string;
  checkpointById: Record<string, Checkpoint>;
  outgoingByCheckpoint: Record<string, NormalizedTransition[]>;
  qualityByKey: Record<string, Quality>;
  cardFieldByQuality?: CardFieldIndex;
  reachableByCheckpoint: Record<string, string[]>;
  chapterById?: Record<string, Chapter>;
  chapterByCheckpoint?: Record<string, string>;
  life?: StoryLife;
}

export interface ValidationError {
  path: string;
  message: string;
}

export const placeholderEnumValues = (quality: Pick<Quality, "type" | "latching" | "values">): string[] =>
  quality.type === "enum" && quality.latching === true
    ? (quality.values ?? []).filter((value) => (PLACEHOLDER_ENUM_VALUES as readonly string[]).includes(value.trim().toLowerCase()))
    : [];

// What a story may play with but should not ship with. The parser answers a story or its
// errors, so the warnings are their own read of the parsed story, shared by the Studio's diagnostic
// and the import path.
export const storyWarnings = (story: Pick<Story, "qualities">): ValidationError[] =>
  story.qualities.flatMap((quality, index) => {
    const placeholders = placeholderEnumValues(quality);
    return placeholders.length
      ? [{
        path: `qualities.${index}.values`,
        message: `'${quality.key}' latches, so the first read decides and will not change; ${placeholders.join(", ")} cannot mean "not set yet" — the unset state is the absence of a value`,
      }]
      : [];
  });

export const isValidationErrorList = (value: unknown): value is ValidationError[] => {
  return Array.isArray(value) && value.every((entry) => {
    return Boolean(entry) && typeof entry === "object" && typeof (entry as ValidationError).path === "string";
  });
};
