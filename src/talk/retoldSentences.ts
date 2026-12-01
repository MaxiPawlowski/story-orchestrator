import { CROSS_VOICE_MIN_KEPT } from "./crossVoice";
import { isWorldVerb } from "./worldSentences";

export interface RetoldTrim {
  text: string;
  sentences: number;
  removed: number;
}

export const RETOLD_SHARED_MIN = 4;
export const RETOLD_SHARE = 0.5;

const QUOTE = /["“”]/u;
const WRAPPED = /^([ \t>]*)(\*?)([^*]*?)(\*?)([ \t]*)$/u;
const SENTENCE_BREAK = /(?<=[.!?…])\s+(?=\p{Lu})/u;
const WORD = /\p{L}[\p{L}'’-]*/gu;
const STOP = new Set(["with", "that", "this", "from", "into", "onto", "over", "under", "through", "their", "there", "them", "they", "then", "than", "what", "when",
  "where", "which", "while", "have", "has", "had", "been", "being", "were", "your", "yours", "just", "like", "only", "very", "still", "itself", "himself", "herself",
  "themselves", "each", "other", "another", "some", "more", "most", "much", "such", "back", "down", "away", "against", "across", "around", "before", "after",
  "again", "toward", "towards", "upon", "about", "every", "even", "also", "both", "does", "doing", "done", "would", "could", "should", "will", "shall", "might",
  "must", "it's", "its", "his", "her", "hers", "she", "he's", "she's", "not", "nor", "but", "and", "the", "for", "one", "two", "three", "moment", "beat", "instant"]);

const stem = (word: string): string => {
  const lower = word.toLowerCase().replace(/[’']s$/u, "").replace(/’/g, "'");
  for (const suffix of ["ing", "ed", "es", "s"]) {
    if (lower.length - suffix.length >= 4 && lower.endsWith(suffix)) return lower.slice(0, -suffix.length).replace(/y$/u, "i");
  }
  return lower.replace(/y$/u, "i");
};

interface Told {
  stems: Set<string>;
  verbs: Set<string>;
}

const words = (sentence: string) => (sentence.match(WORD) ?? []).filter((word) => word.length >= 4 && !STOP.has(word.toLowerCase()));

export const toldOf = (sentence: string): Told => {
  const list = words(sentence);
  return { stems: new Set(list.map(stem)), verbs: new Set(list.filter(isWorldVerb).map(stem)) };
};

const narrationSentences = (text: string): string[] => text.replace(/\r\n/g, "\n").split("\n").flatMap((line) => {
  const unquoted = line.replace(/["“][^"”]*["”]/gu, " ");
  return unquoted.replace(/[*_]/g, " ").trim().split(SENTENCE_BREAK).filter((sentence) => sentence.trim());
});

const sharedVerb = (a: Told, b: Told) => [...a.verbs].some((verb) => b.stems.has(verb)) || [...b.verbs].some((verb) => a.stems.has(verb));

export const retells = (sentence: string, told: readonly Told[]): boolean => {
  const own = toldOf(sentence);
  if (own.stems.size < RETOLD_SHARED_MIN) return false;
  return told.some((other) => {
    let shared = 0;
    for (const word of own.stems) if (other.stems.has(word)) shared += 1;
    return shared >= RETOLD_SHARED_MIN && shared / own.stems.size >= RETOLD_SHARE && sharedVerb(own, other);
  });
};

export const trimRetoldSentences = (text: string, round: readonly string[], minKept: number = CROSS_VOICE_MIN_KEPT): RetoldTrim | null => {
  const told = round.flatMap(narrationSentences).map(toldOf).filter((entry) => entry.stems.size >= RETOLD_SHARED_MIN);
  if (!told.length) return null;
  const plain = text.replace(/\r\n/g, "\n");
  const out: string[] = [];
  let sentences = 0;
  for (const line of plain.split("\n")) {
    const wrap = QUOTE.test(line) ? null : WRAPPED.exec(line);
    if (!wrap || wrap[2] !== wrap[4] || !wrap[3].trim()) {
      out.push(line);
      continue;
    }
    const all = wrap[3].trim().split(SENTENCE_BREAK);
    const keep = all.filter((sentence) => !retells(sentence, told));
    sentences += all.length - keep.length;
    if (keep.length === all.length) out.push(line);
    else if (keep.length) out.push(`${wrap[1]}${wrap[2]}${keep.join(" ")}${wrap[4]}${wrap[5]}`);
  }
  if (!sentences) return null;
  const rest = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return rest.replace(/[\s*_~>"“”]/gu, "").length < minKept ? null : { text: rest, sentences, removed: plain.length - rest.length };
};
