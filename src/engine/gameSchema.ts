import type { GateNode, NpcReplyEffect, PrimitiveValue } from "./schema";

export * from "./codexSchema";
export * from "./observationSchema";
export * from "./offerSchema";
export * from "./pressureSchema";

export const QUALITY_DISPLAY_AS = ["meter", "count", "word", "item", "boxes"] as const;
export type QualityDisplayAs = (typeof QUALITY_DISPLAY_AS)[number];
export const BOXES_MAX = 12;

export interface DisplayBand {
  max?: number;
  label: string;
  warn?: string;
}

export type DisplayNarrate = "omniscient" | false;

export interface QualityDisplay {
  public: true;
  label: string;
  as: QualityDisplayAs;
  group?: string;
  min?: number;
  max?: number;
  bands?: DisplayBand[];
  hide_when_empty?: boolean;
  trend?: boolean;
  narrate?: DisplayNarrate;
}

export interface QuestProgress {
  quality: string;
  of: number;
}

export interface QuestStep {
  text: string;
  done_when: GateNode;
  failed_when?: GateNode;
  visible_when?: GateNode;
  progress?: QuestProgress;
  optional?: boolean;
  alternative_of?: number;
}

export interface QuestRewardEffects {
  world_info?: unknown;
  cast_changes?: unknown;
  npc_replies?: NpcReplyEffect[];
}

export type RewardWrite = PrimitiveValue | { add: number };

export interface QuestReward {
  set?: Record<string, RewardWrite>;
  effects?: QuestRewardEffects;
  label?: string;
  visible_when?: GateNode;
}

export const QUEST_FROM = ["offered", "active"] as const;
export type QuestFrom = (typeof QUEST_FROM)[number];

export interface QuestConsequence {
  id: string;
  when?: GateNode;
  set?: Record<string, RewardWrite>;
  effects?: QuestRewardEffects;
  label?: string;
  visible_when?: GateNode;
}

export interface QuestResolution {
  id: string;
  when: GateNode;
  label?: string;
  recap?: RecapText;
  from?: QuestFrom[];
  consequences?: QuestConsequence[];
}

export type QuestRequirement = string | { quest: string; resolution: string[] };

export interface QuestLabels {
  done?: string;
  failed?: string;
}

export interface Quest {
  id: string;
  title: string;
  kind: "side";
  visible_when?: GateNode;
  offered_when?: GateNode;
  done_when?: GateNode;
  failed_when?: GateNode;
  steps: QuestStep[];
  requires?: QuestRequirement[];
  progress?: QuestProgress;
  labels?: QuestLabels;
  giver?: string;
  author_note?: string;
  reward?: QuestReward;
  promise?: boolean;
  recap?: QuestRecap;
  recap_when?: GateNode;
  resolutions?: QuestResolution[];
  precedence?: string[];
  hold_when_ambiguous?: boolean;
  stakes?: string;
  stakeholders?: import("./pressureSchema").QuestStakeholder[];
  discoveries?: string[];
  pressures?: import("./pressureSchema").QuestPressure[];
}

export interface RecapText {
  text?: string;
  because?: string;
}

export interface QuestRecap {
  done?: RecapText;
  failed?: RecapText;
}

export const CHECK_NARRATE = ["public", "hidden"] as const;
export type CheckNarrate = (typeof CHECK_NARRATE)[number];
export const CHECK_DEGREES = ["miss", "weak", "strong"] as const;
export type CheckDegree = (typeof CHECK_DEGREES)[number];
export const CHECK_DICE_MAX = 4;
export const CHECK_COSTS_MAX = 4;
export const CHECK_COST_TEXT_MAX = 120;

export interface CheckRoll {
  sides: number;
  target: number;
  dice?: number;
}

export interface CheckModifier {
  q: string;
  v: PrimitiveValue;
  add: number;
  label?: string;
  hint?: string;
}

export interface CheckOutcomeBands {
  quality: string;
  bands: "margin";
  partial_margin: number;
  costs?: string[];
  twist_cue?: string;
}

export interface StoryCheck {
  id: string;
  label?: string;
  quality: string;
  roll: CheckRoll;
  advantage?: number;
  modifiers?: CheckModifier[];
  narrate: CheckNarrate;
  outcome?: CheckOutcomeBands;
  twist?: { quality: string };
  push_cost?: string;
  when?: GateNode;
  hint_when?: GateNode;
}

export interface Milestone {
  id: string;
  title: string;
  when: GateNode;
  secret?: boolean;
  recap?: RecapText;
  recap_when?: GateNode;
}

export const WIDGET_KINDS = ["meters", "track", "log", "clock", "board", "clues", "map", "html", "roster", "timeline", "scene"] as const;
export type WidgetKind = (typeof WIDGET_KINDS)[number];
export const WIDGET_AUDIENCES = ["player", "author"] as const;
export type WidgetAudience = (typeof WIDGET_AUDIENCES)[number];
export const WIDGET_ACCENTS = ["default", "gold", "green", "red", "blue", "violet"] as const;
export type WidgetAccent = (typeof WIDGET_ACCENTS)[number];
export const WIDGET_ICONS = ["scroll", "flag", "star", "heart", "shield", "hourglass", "compass", "key", "gem", "book"] as const;
export type WidgetIcon = (typeof WIDGET_ICONS)[number];

export type WidgetBind =
  | { quality: string }
  | { qualities: string[] }
  | { group: string }
  | { quests: true }
  | { path: true }
  | { arcs: true }
  | { releases: string };

export interface WidgetOptions {
  limit?: number;
  closed?: boolean;
  time?: boolean;
  standing?: boolean;
}

export interface WidgetClue {
  id: string;
  text: string;
  when: GateNode;
  action?: string;
}

export interface WidgetClueLink {
  from: string;
  to: string;
  label?: string;
}

export interface WidgetPin {
  id: string;
  label: string;
  x: number;
  y: number;
  checkpoint?: string;
  when?: GateNode;
  action?: string;
}

export interface WidgetRosterRow {
  id: string;
  label?: string;
  member?: string;
  quality?: string;
  faction?: string;
  when?: GateNode;
}

export interface StoryWidget {
  id: string;
  kind: WidgetKind;
  title: string;
  bind?: WidgetBind;
  options?: WidgetOptions;
  visible_when?: GateNode;
  audience: WidgetAudience;
  accent?: WidgetAccent;
  icon?: WidgetIcon;
  clues?: WidgetClue[];
  links?: WidgetClueLink[];
  image?: string;
  pins?: WidgetPin[];
  template?: string;
  source?: string;
  actions?: WidgetIntent[];
  rows?: WidgetRosterRow[];
  dates?: Record<string, string>;
}

export const WIDGET_DRAWER_TABS = ["overview", "memory"] as const;
export type WidgetDrawerTab = (typeof WIDGET_DRAWER_TABS)[number];

export interface WidgetIntent {
  id: string;
  text: string;
  open?: WidgetDrawerTab;
  check?: string;
}

export const questClosedKey = (questId: string): string => `quest_${questId}_closed`;

export const LAPSED_RESOLUTION = "lapsed";

export const questConsequenceKey = (questId: string, resolutionId: string, consequenceId: string): string => `quest_${questId}_${resolutionId}_c_${consequenceId}`;

export const QUEST_LIFECYCLE = ["hidden", "offered", "active"] as const;

export const checkRolledKey = (checkId: string): string => `check_${checkId}_rolled`;

export const checkPushedKey = (checkId: string): string => `check_${checkId}_pushed`;

