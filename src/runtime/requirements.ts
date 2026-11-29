import { castMemberNames, fixedPlayerName, type NormalizedStory } from "@engine/index";
import { getAllCharacterNames, getContext, listGroupMembers, listMutedGroupMembers, listPersonas, readLoreBindings } from "@services/STAPI";
import { readRequirements, type RequirementsOptions } from "./requirementsRead";
import type { MemoryMirrorBook, RequirementsState } from "./types";
import { scanGatingActive } from "./worldInfoMode";
import { storyLoreActive } from "./storyLore";
import { castHistory, expectedCastMutes } from "./castEffect";

export const storyRequirements = (story: Pick<NormalizedStory, "requirements" | "roster">): NormalizedStory["requirements"] => {
  const members = story.requirements?.members;
  return members?.length ? { ...story.requirements, members: castMemberNames(story.roster ?? [], members) } : story.requirements;
};

export function evaluateRequirements(story: NormalizedStory | null, options: RequirementsOptions,
  storyCast: Array<{ member: string; disabled: boolean }> = [], activeCast?: unknown, path: readonly string[] = []): RequirementsState {
  if (!story) return { ready: true, missingPersonas: [], missingMembers: [], missingLorebooks: [] };
  const context = getContext();
  const persona = typeof context.name1 === "string" ? context.name1 : "";
  const requirements = storyRequirements(story);
  const members = Boolean(requirements?.members?.length);
  const storyMuted = storyCast.filter((entry) => entry.disabled).map((entry) => entry.member.replace(/\.[a-z0-9]+$/i, ""));
  return readRequirements(requirements, {
    persona,
    fixedName: fixedPlayerName(story),
    ...(requirements?.personas?.length ? { personas: listPersonas() } : {}),
    members: members ? listGroupMembers() : [],
    muted: members ? listMutedGroupMembers() : [],
    storyMuted: expectedCastMutes(story.roster, activeCast, storyMuted, castHistory(story, path)),
    cards: members ? getAllCharacterNames() : [],
    lore: readLoreBindings(),
  }, options);
}

export const requirementsOptions = (book: MemoryMirrorBook | null, scan = scanGatingActive()): RequirementsOptions => {
  const chatId = getContext().chatId ?? null;
  return { scan, mirrorBook: book && chatId !== null && book.chatId === chatId ? book.name : null, storyLore: storyLoreActive() };
};
