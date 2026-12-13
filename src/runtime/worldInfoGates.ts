import { addGatedEntry, consequenceWorldInfo, gatedWorldInfo, loreAlongPath, readWorldInfoEffect, validStagedFrom, type GatedWorldInfo, type NormalizedStory } from "@engine/index";
import { bookKey } from "./worldInfoMatch";
import { MIRROR_BOOK_PREFIX } from "./mirrorReaper";
import { gameLayer } from "@engine/validate/gameLayer";
import { loreWhileWorldInfo } from "@engine/loreWhile";

export interface WorldInfoBookPlan {
  lorebook: string;
  enable: string[];
  disable: string[];
}

// A lorebook is global, so its flags say nothing about this chat. The chat's state is rebuilt from
// its own path instead: every gated entry starts off, then each checkpoint entered switches its
// entries in order (enables, then disables), which is what one continuous run of that path leaves.
const MIRROR_KEY = bookKey(MIRROR_BOOK_PREFIX);

export const isMemoryMirrorBook = (lorebook: string): boolean => bookKey(lorebook).startsWith(MIRROR_KEY);

const lorePlans = (plans: WorldInfoBookPlan[]): WorldInfoBookPlan[] => plans.filter((plan) => !isMemoryMirrorBook(plan.lorebook));

let lifetimeOn: () => boolean = () => true;

export const setLoreLifetimeReader = (read: () => boolean) => { lifetimeOn = read; };

export const loreLifetimeOn = (): boolean => lifetimeOn();

let loreWhileOn: () => boolean = () => true;

export const setLoreWhileReader = (read: () => boolean) => { loreWhileOn = read; };

let approachRead: (story: NormalizedStory) => unknown[] = () => [];

export const setApproachLoreReader = (read: (story: NormalizedStory) => unknown[]) => { approachRead = read; };

export function worldInfoPlan(story: NormalizedStory, path: string[], consequences: readonly unknown[] = [], earned: readonly unknown[] = [],
  lifetime: boolean = loreLifetimeOn()): WorldInfoBookPlan[] {
  const enabled: GatedWorldInfo = new Map([...loreAlongPath(story, path, lifetime)].map(([lorebook, comments]) => [lorebook, new Set(comments.keys())]));
  const switches = [...consequences, ...earned].map(readWorldInfoEffect);
  for (const { enable, disable } of switches) {
    enable.forEach((ref) => ref.comments.forEach((comment) => addGatedEntry(enabled, ref.lorebook, comment)));
    disable.forEach((ref) => ref.comments.forEach((comment) => enabled.get(ref.lorebook)?.delete(comment)));
  }
  return lorePlans([...gatedWorldInfo([story])].map(([lorebook, comments]) => {
    const on = enabled.get(lorebook) ?? new Set<string>();
    return { lorebook, enable: [...comments].filter((comment) => on.has(comment)), disable: [...comments].filter((comment) => !on.has(comment)) };
  }));
}

// Switching a chat away from a story turns off everything that story gates, except what the story
// taking over gates too: that story's own plan decides those.
// The book is matched the way the file write resolves it (file id, case-insensitive), or two stories
// spelling one book differently would release what the incoming story had just switched on.
export function releasePlan(owners: unknown[], keep: unknown | null): WorldInfoBookPlan[] {
  const kept: GatedWorldInfo = new Map();
  for (const [lorebook, comments] of gatedWorldInfo(keep ? [keep] : [])) comments.forEach((comment) => addGatedEntry(kept, bookKey(lorebook), comment));
  return lorePlans([...gatedWorldInfo(owners)]
    .map(([lorebook, comments]) => ({ lorebook, enable: [], disable: [...comments].filter((comment) => !kept.get(bookKey(lorebook))?.has(comment)) }))
    .filter((plan) => plan.disable.length > 0));
}

export const earnedWorldInfo = (story: NormalizedStory, values: Readonly<Record<string, unknown>>): unknown[] => [
  ...(story.life ? gameLayer()?.life.lifeWorldInfo(story, values) ?? [] : []),
  ...(story.lore_while && loreWhileOn() ? loreWhileWorldInfo(story, values) : []),
  ...(story.quests?.some((quest) => quest.pressures?.length) ? gameLayer()?.situations.pressureWorldInfo(story, values) ?? [] : []),
];

export interface EarnedSwitches {
  consequences: unknown[];
  earned: unknown[];
  approach?: unknown[];
}

export const NO_EARNED_SWITCHES: EarnedSwitches = { consequences: [], earned: [] };

export const earnedSwitches = (story: NormalizedStory | null, values: Readonly<Record<string, unknown>>): EarnedSwitches => {
  if (!story) return NO_EARNED_SWITCHES;
  const approach = approachRead(story);
  return { consequences: consequenceWorldInfo(story, values), earned: earnedWorldInfo(story, values), ...(approach.length ? { approach } : {}) };
};

export const earnedSwitchesKey = (switches: EarnedSwitches): string =>
  (switches.consequences.length || switches.earned.length || switches.approach?.length
    ? JSON.stringify([switches.consequences, switches.earned, ...(switches.approach?.length ? [switches.approach] : [])]) : "");

export function stagedPath(path: string[], stagedFrom: number | undefined): string[] {
  const from = validStagedFrom(stagedFrom, path.length);
  return from === undefined ? path : path.slice(from);
}
