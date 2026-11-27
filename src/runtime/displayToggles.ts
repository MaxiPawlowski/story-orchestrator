import type { StoryDisplay, StoryDisplayToggle } from "@engine/index";
import { isRecord } from "@utils/guards";

export const PRESENCE_TOGGLES = ["continueList", "groupCard", "chapterCard", "wand", "rollChips", "suggestions", "journal", "statSheet", "widgets"] as const;
export type PresenceToggle = (typeof PRESENCE_TOGGLES)[number];

export const STORY_TOGGLE_KEYS: Record<PresenceToggle, StoryDisplayToggle> = {
  continueList: "continue_list",
  groupCard: "group_card",
  chapterCard: "chapter_card",
  wand: "wand",
  rollChips: "roll_chips",
  suggestions: "suggestions",
  journal: "journal",
  statSheet: "stat_sheet",
  widgets: "widgets",
};

export interface PresenceSettings extends Record<PresenceToggle, boolean> {
  listBadges: boolean;
  htmlWidgets: boolean;
}

export const PRESENCE_SETTING_KEYS = ["listBadges", ...PRESENCE_TOGGLES, "htmlWidgets"] as const;

export const defaultPresenceSettings = (): PresenceSettings => ({
  listBadges: true, continueList: true, groupCard: true, chapterCard: true, wand: true, rollChips: true, suggestions: true, journal: true, statSheet: true, widgets: true, htmlWidgets: true,
});

export const sanitizePresenceSettings = (value: unknown): PresenceSettings => {
  const source = isRecord(value) ? value : {};
  const on = (key: keyof PresenceSettings) => source[key] !== false;
  return {
    listBadges: on("listBadges"), continueList: on("continueList"), groupCard: on("groupCard"), chapterCard: on("chapterCard"), wand: on("wand"), rollChips: on("rollChips"),
    suggestions: on("suggestions"), journal: on("journal"), statSheet: on("statSheet"), widgets: on("widgets"), htmlWidgets: on("htmlWidgets"),
  };
};

export const CHAT_ELEMENTS = ["dividers", "because", "chips", "questAccept", "discovery", "gateMeter"] as const;
export type ChatElement = (typeof CHAT_ELEMENTS)[number];
export type ChatElementSettings = Record<ChatElement, boolean>;

export const defaultChatElements = (): ChatElementSettings => ({ dividers: true, because: true, chips: true, questAccept: true, discovery: true, gateMeter: true });

export const sanitizeChatElements = (value: unknown): ChatElementSettings => {
  const source = isRecord(value) ? value : {};
  return {
    dividers: source.dividers !== false, because: source.because !== false, chips: source.chips !== false, questAccept: source.questAccept !== false,
    discovery: source.discovery !== false, gateMeter: source.gateMeter !== false,
  };
};

export const storyAllows = (display: StoryDisplay | null | undefined, toggle: PresenceToggle): boolean => display?.[STORY_TOGGLE_KEYS[toggle]] !== false;

export const shownFor = (display: StoryDisplay | null | undefined, install: Pick<PresenceSettings, PresenceToggle>, toggle: PresenceToggle): boolean =>
  storyAllows(display, toggle) && install[toggle] === true;

export type PresenceShown = Record<PresenceToggle, boolean>;

export const presenceShown = (display: StoryDisplay | null | undefined, install: Pick<PresenceSettings, PresenceToggle>): PresenceShown =>
  Object.fromEntries(PRESENCE_TOGGLES.map((toggle) => [toggle, shownFor(display, install, toggle)])) as PresenceShown;
