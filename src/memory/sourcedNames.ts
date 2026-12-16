import { isEstablished } from "./conflicts";
import type { MemoryEntry } from "./types";
import { NEGATION } from "./words";

export interface NameSourceRow {
  text: string;
  user: boolean;
}

export interface NameIndex {
  phrases: string;
  capitals: ReadonlySet<string>;
  rows: readonly NameSourceRow[];
}

const CONNECTORS = new Set(["of", "the", "de", "von", "van", "du", "la", "le"]);
const LEADING = new Set(["a", "an", "the", "he", "she", "it", "they", "we", "you", "i", "his", "her", "their", "its", "this", "that", "these", "those",
  "there", "here", "when", "after", "before", "then", "now", "and", "but", "or", "if", "so", "no", "yes", "one", "some", "every", "each", "all"]);
const NAME = /\p{Lu}[\p{L}\p{N}'’-]*(?:\s+(?:(?:of|the|de|von|van)\s+)*\p{Lu}[\p{L}\p{N}'’-]*)*/gu;
const MID_CAPITAL = /(?<=[^\s.!?:;"“”*([])\s+(\p{Lu}[\p{L}\p{N}'’-]*)/gu;
const SENTENCE_START = /[.!?:;"“”*([]$/u;
const LETTER = /[\p{L}\p{N}]/u;

const bare = (word: string): string => word.replace(/(?:['’]s|['’])$/u, "").replace(/-+$/u, "");

const startsSentence = (text: string, at: number): boolean => {
  const before = text.slice(0, at).trimEnd();
  return !before || SENTENCE_START.test(before);
};

const nameWords = (raw: string, sentenceStart: boolean): string[] | null => {
  let words = bare(raw.trim()).split(/\s+/).filter(Boolean);
  let start = sentenceStart;
  if (words.length && LEADING.has(words[0].toLowerCase())) {
    words = words.slice(1);
    start = false;
  }
  while (words.length && CONNECTORS.has(words[0].toLowerCase())) words = words.slice(1);
  if (!words.length || (start && words.length === 1)) return null;
  return words.map(bare);
};

export function namesIn(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(NAME)) {
    const words = nameWords(match[0], startsSentence(text, match.index ?? 0));
    if (words) found.add(words.join(" "));
  }
  return [...found];
}

const entityName = (entity: string): string | null => {
  const words = /^\p{Lu}/u.test(entity.trim()) ? nameWords(entity, false) : null;
  return words ? words.join(" ") : null;
};

export function containsTerm(haystack: string, needle: string): boolean {
  if (!needle) return false;
  let at = haystack.indexOf(needle);
  while (at >= 0) {
    if (!LETTER.test(haystack.charAt(at - 1)) && !LETTER.test(haystack.charAt(at + needle.length))) return true;
    at = haystack.indexOf(needle, at + 1);
  }
  return false;
}

export function buildNameIndex(authored: readonly string[], rows: readonly NameSourceRow[]): NameIndex {
  const joined = authored.filter((text) => text.trim()).join("\n");
  const capitals = new Set<string>();
  for (const match of joined.matchAll(MID_CAPITAL)) capitals.add(bare(match[1]).toLowerCase());
  return { phrases: joined.toLowerCase(), capitals, rows: rows.map((row) => ({ text: row.text.toLowerCase(), user: row.user })) };
}

export const withRows = (index: NameIndex, rows: readonly NameSourceRow[]): NameIndex =>
  ({ ...index, rows: rows.map((row) => ({ text: row.text.toLowerCase(), user: row.user })) });

export function knownNameCheck(index: NameIndex, extra: readonly string[]): (name: string) => boolean {
  const more = buildNameIndex(extra, []);
  return (name) => authoredName(name, index) || authoredName(name, more)
    || index.rows.some((row) => row.user && containsTerm(row.text, name.toLowerCase()));
}

export const unknownNames = (texts: readonly string[], known: (name: string) => boolean): string[] =>
  [...new Set(texts.flatMap((text) => namesIn(text)))].filter((name) => !known(name)).sort();

const capitalKnown = (word: string, capitals: ReadonlySet<string>): boolean => {
  const lower = word.toLowerCase();
  return capitals.has(lower) || (lower.endsWith("s") && capitals.has(lower.slice(0, -1))) || capitals.has(`${lower}s`);
};

export function authoredName(name: string, index: NameIndex): boolean {
  const words = name.split(/\s+/);
  if (containsTerm(index.phrases, name.toLowerCase())) return true;
  if (words.some((word) => CONNECTORS.has(word.toLowerCase()))) return false;
  return words.every((word) => capitalKnown(word, index.capitals));
}

export function playerIntroduced(name: string, index: NameIndex): boolean {
  const needle = name.toLowerCase();
  return index.rows.find((row) => containsTerm(row.text, needle))?.user === true;
}

export function unsourcedNames(entry: Pick<MemoryEntry, "text" | "entities">, index: NameIndex): string[] {
  const candidates = new Set(namesIn(entry.text));
  for (const entity of entry.entities ?? []) {
    const name = entityName(entity);
    if (name) candidates.add(name);
  }
  return [...candidates].filter((name) => !authoredName(name, index) && !playerIntroduced(name, index)).sort();
}

export function stampUnsourced(entries: MemoryEntry[], index: NameIndex): MemoryEntry[] {
  return entries.map((entry) => {
    if (entry.provenance?.origin === "player") return entry;
    const unsourced = unsourcedNames(entry, index);
    return unsourced.length ? { ...entry, unsourced } : entry;
  });
}

export const provisionalNames = (entry: Pick<MemoryEntry, "unsourced" | "promotedAt">): string[] => {
  const promoted = new Set((entry.promotedAt ?? []).map((at) => at.name));
  return (entry.unsourced ?? []).filter((name) => !promoted.has(name));
};

export const heldUnsourced = (entry: MemoryEntry): boolean => (provisionalNames(entry).length > 0 || entry.unanchored === true) && !isEstablished(entry);

export const isSourced = (entry: MemoryEntry): boolean => !heldUnsourced(entry);

export interface PlayerLine {
  messageId: number;
  text: string;
}

const QUESTION_START = /^(?:who|what|where|which)\b/;

const takesUp = (text: string, name: string): boolean => (text.match(/[^.!?]+[.!?]*/g) ?? []).some((sentence) => {
  const body = sentence.replace(/[*"“”_]+/g, " ").trim();
  if (sentence.trimEnd().endsWith("?") || QUESTION_START.test(body)) return false;
  return body.split(/[,;:—–]|\bbut\b/).some((clause) => containsTerm(clause, name) && !NEGATION.test(clause));
});

export function promoteNamed(entries: MemoryEntry[], lines: readonly PlayerLine[], boundary: number): MemoryEntry[] {
  if (!lines.length) return entries;
  let changed = false;
  const next = entries.map((entry) => {
    const open = provisionalNames(entry);
    if (!open.length) return entry;
    const after = lines.filter((line) => line.messageId > (entry.messageId ?? -1)).map((line) => ({ ...line, text: line.text.toLowerCase() }));
    const promoted = open.flatMap((name) => {
      const line = after.find((candidate) => takesUp(candidate.text, name.toLowerCase()));
      return line ? [{ name, messageId: line.messageId, boundary }] : [];
    });
    if (!promoted.length) return entry;
    changed = true;
    return { ...entry, promotedAt: [...(entry.promotedAt ?? []), ...promoted] };
  });
  return changed ? next : entries;
}
