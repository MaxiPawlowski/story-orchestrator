import type { NameIndex } from "@memory/index";

let latest: { storyId: string; index: NameIndex } | null = null;

export const setTruthIndex = (storyId: string, index: NameIndex): void => { latest = { storyId, index }; };

export const truthIndexFor = (storyId: string | null | undefined): NameIndex | null => (storyId && latest?.storyId === storyId ? latest.index : null);
