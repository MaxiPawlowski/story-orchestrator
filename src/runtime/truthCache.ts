import type { NameIndex } from "@memory/index";

let latest: { chatId: string; storyId: string; index: NameIndex } | null = null;

export const setTruthIndex = (chatId: string, storyId: string, index: NameIndex): void => { latest = { chatId, storyId, index }; };

export const truthIndexFor = (chatId: string | null | undefined, storyId: string | null | undefined): NameIndex | null =>
  (chatId && storyId && latest?.chatId === chatId && latest.storyId === storyId ? latest.index : null);
