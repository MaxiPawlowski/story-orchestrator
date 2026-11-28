import type { CuratorEntryView } from "@stagecraft/index";

const NOT_NAMES = new Set(["a", "an", "the", "he", "she", "it", "they", "we", "you", "i", "his", "her", "their", "its", "this", "that", "these", "those",
  "there", "here", "when", "after", "before", "then", "now", "and", "but", "or", "if", "so", "no", "yes", "one", "some", "every", "each", "all"]);

const namesIn = (text: string): string[] => [...text.matchAll(/\b[A-Z][\p{L}'’-]+(?:\s+[A-Z][\p{L}'’-]+)*/gu)]
  .map((match) => match[0].trim().toLowerCase())
  .filter((name) => !NOT_NAMES.has(name));

export const uncoveredNames = (facts: string[], entries: CuratorEntryView[], roster: string[]): string[] => {
  const counts = new Map<string, number>();
  for (const fact of facts) for (const name of new Set(namesIn(fact))) counts.set(name, (counts.get(name) ?? 0) + 1);
  const covered = entries.map((entry) => [entry.comment, ...entry.keys, entry.content].join("\n").toLowerCase());
  const cast = roster.map((name) => name.trim().toLowerCase());
  return [...counts].filter(([name, count]) => count >= 2 && !cast.some((member) => member.includes(name) || name.includes(member))
    && !covered.some((text) => text.includes(name))).map(([name]) => name);
};
