import type { NormalizedStory } from "@engine/index";
import type { ExtensionConflict } from "@services/stHost/extensionConflicts";

export type { ExtensionConflict };

let readConflicts: () => ExtensionConflict[] = () => [];

export const readExtensionConflictsWith = (read: () => ExtensionConflict[]): (() => void) => {
  readConflicts = read;
  return () => {
    if (readConflicts === read) readConflicts = () => [];
  };
};

const exclusiveLore = (story: NormalizedStory | null): boolean => Boolean(story?.lore_select?.exclusive && story.lore_select.lorebooks.length);

const hasNpcReplies = (story: NormalizedStory): boolean =>
  (story.checkpoints ?? []).some((checkpoint) => Array.isArray(checkpoint.effects?.npc_replies) && checkpoint.effects.npc_replies.length > 0);

const hasLorebooks = (story: NormalizedStory): boolean => (story.requirements?.lorebooks ?? []).length > 0;

const keepsClock = (story: NormalizedStory): boolean => Boolean(story.life?.clock);

const STORY_NEEDS: Partial<Record<ExtensionConflict, (story: NormalizedStory) => boolean>> = {
  "vectors-world-info": exclusiveLore,
  "cc-send-if-empty": hasNpcReplies,
  "nemo-lorebook-spacing": hasLorebooks,
  worldsapart: hasLorebooks,
  "story-tracker": keepsClock,
};

const applies = (story: NormalizedStory, id: ExtensionConflict): boolean => STORY_NEEDS[id]?.(story) ?? true;

export const extensionConflictsFor = (story: NormalizedStory | null, found: readonly ExtensionConflict[]): ExtensionConflict[] =>
  story ? found.filter((id) => applies(story, id)) : [];

export const extensionConflicts = (story: NormalizedStory | null): ExtensionConflict[] => extensionConflictsFor(story, readConflicts());
