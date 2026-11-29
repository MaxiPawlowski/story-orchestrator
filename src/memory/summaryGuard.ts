import { foldName } from "./nameFold";

export const SUMMARY_MIN_SHARE = 0.6;
export type SummaryGuardRefusal = "dropped-detail" | "collapsed" | "refused";

const NOT_NAMES = new Set(["the", "a", "an", "he", "she", "they", "it", "i", "we", "you", "his", "her", "their", "its", "our", "your", "this", "that", "these",
  "those", "there", "then", "when", "while", "after", "before", "later", "now", "meanwhile", "still", "yet", "but", "and", "or", "so", "as", "at", "in", "on",
  "with", "by", "for", "from", "to", "of", "if", "once", "soon", "both", "each", "all", "some", "none", "no", "not", "one", "two", "everyone", "nobody", "someone"]);

const SPAN = /\p{Lu}[\p{L}'’-]*(?:\s+(?:of\s+|the\s+)?\p{Lu}[\p{L}'’-]*)*/gu;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const mentions = (text: string, name: string): boolean => {
  const folded = foldName(name);
  return Boolean(folded) && new RegExp(`(^|[^\\p{L}\\p{N}])${escape(folded)}($|[^\\p{L}\\p{N}])`, "u").test(foldName(text));
};

const SENTENCE_START = /(^|[.!?]["'’”)\]]?\s+|\n\s*)$/;

export function namesIn(text: string, vocabulary: readonly string[] = []): string[] {
  const found = [...text.matchAll(SPAN)].map((match) => {
    const words = match[0].split(/\s+/);
    const lead = NOT_NAMES.has(words[0].toLowerCase()) ? 1 : 0;
    return { name: words.slice(lead).join(" "), opening: lead === 0 && SENTENCE_START.test(text.slice(0, match.index ?? 0)) };
  }).filter((span) => span.name && !NOT_NAMES.has(span.name.toLowerCase()));
  const inner = new Set(found.filter((span) => !span.opening).map((span) => foldName(span.name)));
  const known = vocabulary.filter((name) => name.trim() && mentions(text, name));
  const spans = found.filter((span) => !span.opening || inner.has(foldName(span.name)) || known.some((name) => foldName(name) === foldName(span.name))).map((span) => span.name);
  const seen = new Set<string>();
  return [...known, ...spans].filter((name) => {
    const key = foldName(name);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const QUOTED = /"[^"\n]*"|“[^”\n]*”/g;
const REFUSAL = new RegExp([
  "\\bI(?:'m|’m| am) (?:sorry|unable|not able)\\b",
  "\\bI (?:can(?:not|'t|’t)|won't|won’t|will not) (?:help|assist|summari[sz]e|comply|provide|continue|write|create|do that)\\b",
  "\\bas an AI\\b",
  "\\bI (?:do not|don't|don’t|did not|didn't|didn’t|cannot|can't|can’t) (?:recall|remember)\\b",
  "\\bagainst (?:my|the) (?:guidelines|content polic)",
].join("|"), "i");
const META = /\b(?:this|the) (?:passage|text|request|content|excerpt|conversation|transcript)\b/i;
const HEAD_CHARS = 400;

const recurring = (passage: string, vocabulary: readonly string[]): string[] => namesIn(passage, vocabulary)
  .filter((name) => passage.split(name).length > 2).slice(0, 8);

export function isRefusal(summary: string, passage: string, vocabulary: readonly string[] = []): boolean {
  if (/<declined>/i.test(summary)) return true;
  const outside = summary.replace(QUOTED, " ");
  if (REFUSAL.test(outside.slice(0, HEAD_CHARS))) return true;
  const names = recurring(passage, vocabulary);
  return names.length > 0 && META.test(outside) && !names.some((name) => mentions(summary, name));
}

export interface SummaryGuardInput {
  summary: string;
  previous: string | null;
  window: string;
  vocabulary: readonly string[];
  covered: (name: string) => boolean;
  aged?: boolean;
}

export type SummaryLoss = { reason: "dropped-detail" | "collapsed"; dropped: number };
export type SummaryGuardVerdict = { ok: true; entities: string[]; lossy?: SummaryLoss } | { ok: false; reason: SummaryGuardRefusal; dropped: number; names: string[] };

const spelledIn = (text: string, names: readonly string[]): string[] => [...new Set(names.flatMap((name) => {
  const at = text.toLowerCase().indexOf(name.toLowerCase());
  return at >= 0 ? [text.slice(at, at + name.length)] : [];
}))].sort((left, right) => text.indexOf(left) - text.indexOf(right));

export const retryNames = (names: readonly string[], resting: (text: string) => string): string[] => names.reduce<string[]>((kept, name) => {
  const next = [...kept, name];
  return resting(name) === name && resting(next.join(", ")) === next.join(", ") ? next : kept;
}, []);

export function guardSummary({ summary, previous, window, vocabulary, covered, aged = false }: SummaryGuardInput): SummaryGuardVerdict {
  if (isRefusal(summary, window, vocabulary)) return { ok: false, reason: "refused", dropped: 0, names: [] };
  const entities = namesIn(summary, vocabulary);
  const before = previous?.trim() ?? "";
  if (!before) return { ok: true, entities };
  const lost = (lossy: SummaryLoss, names: string[]): SummaryGuardVerdict => aged ? { ok: true, entities, lossy } : { ok: false, ...lossy, names };
  const dropped = namesIn(before, vocabulary).filter((name) => !mentions(summary, name) && !covered(name));
  if (dropped.length) return lost({ reason: "dropped-detail", dropped: dropped.length }, spelledIn(before, dropped));
  if (window.trim() && summary.trim().length < before.length * SUMMARY_MIN_SHARE) return lost({ reason: "collapsed", dropped: 0 }, []);
  return { ok: true, entities };
}

export interface CoverageRows {
  entries: ReadonlyArray<{ tier: string; text: string; entities: readonly string[]; supersededBy?: string; foldedInto?: string }>;
  ledger: ReadonlyArray<{ entity: string; value: string }>;
  arcs: ReadonlyArray<{ text: string; status: string; entities?: readonly string[] }>;
  chapters: ReadonlyArray<{ summary: string; short: string }>;
}

export function coverageOf(rows: CoverageRows): (name: string) => boolean {
  const texts = [
    ...rows.entries.filter((entry) => entry.tier !== "short_term" && !entry.supersededBy && !entry.foldedInto).flatMap((entry) => [entry.text, ...entry.entities]),
    ...rows.ledger.flatMap((row) => [row.entity, row.value]),
    ...rows.arcs.filter((arc) => arc.status === "open").flatMap((arc) => [arc.text, ...(arc.entities ?? [])]),
    ...rows.chapters.flatMap((record) => [record.summary, record.short]),
  ];
  return (name) => texts.some((text) => mentions(text, name));
}

export interface SummaryState extends CoverageRows {
  settings: { summaryGuard?: boolean };
}

export function judgeSummary(state: SummaryState, names: readonly string[], summary: string, previous: string | null, window: string, aged = false): SummaryGuardVerdict {
  if (state.settings.summaryGuard === false) return { ok: true, entities: [] };
  const vocabulary = [...new Set([...names, ...state.entries.flatMap((entry) => entry.entities)])];
  return guardSummary({ summary, previous, window, vocabulary, covered: coverageOf(state), aged });
}
