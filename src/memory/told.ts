import { contentWords, restatesWords } from "./words";
import type { EpistemicEntry, ParsedEpistemicSignal } from "./types";

const nameWords = (name: string): string[] => name.trim().toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3 && word !== "and");

const sameName = (left: string, right: string): boolean => nameWords(left).some((word) => nameWords(right).includes(word));

const keptFromWhom = (entry: EpistemicEntry): string | null => (entry.tag === "hiding" ? entry.hiddenFrom ?? null : entry.tag === "unaware" ? entry.subject : null);

export const toldAloud = (entry: EpistemicEntry, told: readonly ParsedEpistemicSignal[]): boolean => {
  const target = keptFromWhom(entry);
  return Boolean(target) && !entry.pinned && told.some((signal) => signal.tag === "knows" && sameName(target as string, signal.subject)
    && restatesWords(contentWords(entry.content), contentWords(signal.content)));
};

export const toldBy = (told: readonly ParsedEpistemicSignal[]) => (entry: EpistemicEntry): boolean => toldAloud(entry, told);

export const TOLD_RETIRED = "secret row(s) retired: a read says the one it was kept from now knows it";

const toldLine = (entry: EpistemicEntry): string => `${entry.subject} ${entry.tag}${entry.hiddenFrom ? ` from ${entry.hiddenFrom}` : ""}: "${entry.content.slice(0, 120)}"`;

export function journalTold(retired: readonly EpistemicEntry[], told: (entry: EpistemicEntry) => boolean, journal?: (summary: string, note: string) => void): EpistemicEntry[] {
  const rows = retired.filter(told);
  if (rows.length) journal?.(`${rows.length} ${TOLD_RETIRED}`, rows.map(toldLine).join("; "));
  return rows;
}
