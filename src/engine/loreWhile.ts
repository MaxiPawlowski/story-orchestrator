import { evaluateGate } from "./gates";
import { valueReader } from "./quests";
import type { LoreWhile } from "./loreWhileSchema";

type Values = Readonly<Record<string, unknown>>;
type LoreWhileStory = { lore_while?: readonly LoreWhile[] } | null | undefined;

export const heldLoreWhile = (story: LoreWhileStory, values: Values): LoreWhile[] => {
  const rows = story?.lore_while ?? [];
  if (!rows.length) return [];
  const reader = valueReader(values as Record<string, unknown>);
  return rows.filter((row) => evaluateGate(row.when, reader));
};

export const loreWhileWorldInfo = (story: LoreWhileStory, values: Values): unknown[] => heldLoreWhile(story, values).map((row) => row.world_info);

export const loreWhileMoved = (story: LoreWhileStory, before: Values, after: Values): boolean => {
  if (!story?.lore_while?.length) return false;
  const was = heldLoreWhile(story, before).map((row) => row.id).join("|");
  return was !== heldLoreWhile(story, after).map((row) => row.id).join("|");
};
