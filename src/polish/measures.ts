import { STOCK_CONSTRUCTIONS } from "@stagecraft/repetition";
import { foldTerm } from "@utils/termPresent";

export const PROSE_MEASURES_VERSION = 2;

export const PROSE_FAMILIES = [
  "contrast", "instead-of", "dash", "staged-question", "player-echo", "gaze",
  "tricolon", "heartbeat-breath", "apophasis", "litotes", "anaphora", "melodrama", "retold",
] as const;
export type ProseFamily = typeof PROSE_FAMILIES[number];

export const CONTEXT_FAMILIES: readonly ProseFamily[] = ["player-echo", "retold"];

export interface NeedleFamily {
  id: string;
  needles: readonly RegExp[];
}

const shared = (id: string): RegExp => {
  const found = STOCK_CONSTRUCTIONS.find((entry) => entry.id === id);
  if (!found) throw new Error(`no stock construction ${id}`);
  return found.pattern;
};

const POSSESSIVE = "(?:his|her|their|your|my|our)";

export const NEEDLE_FAMILIES: readonly NeedleFamily[] = [
  { id: "contrast", needles: [
    shared("not-but"),
    /\bnot (?:\w+\s){0,2}\w+\s*-+\s*but\b/,
    /\b(?:it|this|that) (?:wasn't|was not|isn't|is not) (?:\w+\s){0,3}\w+[.;,-]+\s*(?:it|this|that) (?:was|is)\b/,
  ] },
  { id: "instead-of", needles: [/\binstead of\b/] },
  { id: "staged-question", needles: [
    /\bwhat (?:do|will|would|should) you do\b/,
    /\bwhat (?:do|will) you say\b/,
    /\bhow (?:do|will) you (?:respond|answer|react|proceed)\b/,
    /\bwhat(?:'s| is) your (?:next )?(?:move|answer|call|choice)\b/,
    /\bthe (?:choice|decision|next move) is yours\b/,
    /\bwhat will it be\b/,
  ] },
  { id: "gaze", needles: [
    /\bgaz(?:e|es|ed|ing)\b/,
    /\bstar(?:e|es|ed|ing)\b/,
    /\beyes (?:locked|lock|locking|met|meet|meeting|narrowed|narrow|narrowing|flicked|flick|flicking|darted|dart|darting|bored|bore|boring into)\b/,
    new RegExp(`\\bmet ${POSSESSIVE} eyes\\b`),
  ] },
  { id: "heartbeat-breath", needles: [
    /\bhearts? (?:pounded|pounding|pounds|hammered|hammering|hammers|raced|racing|races|thudded|thudding|thuds)\b/,
    /\bhearts? (?:skipped|skips|lurched|lurches|stuttered|stutters|leapt|leaped|leaps|clenched|squeezed|drummed|drumming)\b/,
    /\bpulse (?:quickened|quickening|quickens|raced|racing|races|jumped|jumps|thrummed|thrumming|pounded|pounding|spiked|leapt)\b/,
    /\bbreath (?:caught|catches|catching|hitched|hitches|hitching|stilled|stalled|stuttered)\b/,
    /\b(?:let|lets|letting|released|releases|releasing) out (?:a |the )?(?:\w+ )?breath\b/,
    new RegExp(`\\bheld ${POSSESSIVE} breath\\b`),
    /\b(?:sharp|shaky|ragged|shuddering|steadying|trembling) (?:breath|inhale|exhale)\b/,
    shared("held-breath"),
  ] },
  { id: "apophasis", needles: [
    /\bnot to mention\b/,
    /\bneedless to say\b/,
    /\bit goes without saying\b/,
    /\b(?:didn't|did not|doesn't|does not|don't|do not|no) need(?:ed)? to (?:say|ask|mention|explain)\b/,
    /\b(?:didn't|did not|don't|do not) have to (?:say|ask|mention|explain)\b/,
    /\b(?:won't|will not|wouldn't|would not) (?:say|mention|pretend)\b/,
    /\bnothing (?:more )?(?:needed|needs) (?:to be )?said\b/,
    /\bleft unsaid\b/,
    /\bwithout (?:needing|having) to (?:say|ask)\b/,
  ] },
  { id: "litotes", needles: [
    /\bnot un(?!der|til|less|to\b|i(?:t|q|on|v)|do|load|lock|pack|wrap|fold|veil|cover|ders)[a-z]{3,}\b/,
    /\bnot without\b/,
    /\bno (?:small|little|mean) (?:feat|amount|measure|thing|part)\b/,
    /\bnot insignificant\b/,
    /\bnot (?:too |half |all that |entirely )?bad\b/,
  ] },
  { id: "melodrama", needles: [
    /\b(?:smile|grin) that (?:didn't|did not|never) (?:quite )?reach(?:ed)? (?:\w+ )?eyes\b/,
    /\bsomething (?:shifted|snapped|cracked|broke) (?:in|inside|between|behind)\b/,
    /\b(?:the )?air (?:grew|grows|was|felt|turned|hung|seemed) (?:\w+ )?(?:thick|heavy|charged|electric)\b/,
    /\btime (?:seemed to )?(?:stopped|stop|stood still|stand still|slowed|slow|froze|freeze)\b/,
    /\bshivers? (?:ran|runs|raced|crawled|went|shot) (?:down|up)\b/,
    /\bsen(?:t|ds|ding) (?:a )?shivers? (?:down|up)\b/,
    /\bbarely above a whisper\b/,
    /\bjaw (?:clenched|clenching|clenches|tightened|tightening|tightens|set)\b/,
    /\beyes (?:darkened|darkening|darken|softened|softening|soften|hardened|hardening|glinted|glinting|gleamed|gleaming|sparkled|sparkling)\b/,
    /\bthe weight of (?:\w+ )?(?:words|unspoken|silence|everything|it all|the world)\b/,
    shared("mix-of"),
    /\b(?:unreadable expression|expression (?:was )?unreadable)\b/,
    /\bknuckles (?:white|whitening|whitened|turning white)\b/,
    /\b(?:pregnant|deafening|oppressive|heavy|thick) silence\b/,
  ] },
];

const UNIVERSAL_PROBES = ["", " ", "\n", "-"];

export function vacuousNeedles(families: readonly NeedleFamily[] = NEEDLE_FAMILIES): string[] {
  const out: string[] = [];
  for (const family of families) {
    if (!family.needles.length) out.push(`${family.id}: no needles`);
    for (const needle of family.needles) {
      if (!needle.source || UNIVERSAL_PROBES.some((probe) => new RegExp(needle.source, "iu").test(probe))) out.push(`${family.id}: /${needle.source}/`);
    }
  }
  return out;
}

const OPENERS: Readonly<Record<string, string>> = { "\"": "\"", "“": "”" };

export function narrationOf(text: string): string {
  const out = text.split("");
  let start = 0;
  for (const paragraph of text.split("\n")) {
    let close: string | null = null;
    for (let index = 0; index < paragraph.length; index += 1) {
      const char = paragraph[index];
      if (close === null && OPENERS[char]) {
        close = OPENERS[char];
        out[start + index] = " ";
      } else if (close !== null) {
        out[start + index] = char === "\n" ? char : " ";
        if (char === close || (close === "”" && char === "\"")) close = null;
      }
    }
    start += paragraph.length + 1;
  }
  return out.join("");
}

const wordsOf = (text: string): string[] => (foldTerm(text).toLowerCase().match(/[a-z0-9]+(?:'[a-z]+)?/g) ?? []);

const sentencesOf = (text: string): string[] =>
  (text.match(/[^.!?…\n]+[.!?…]*/g) ?? []).map((sentence) => sentence.trim()).filter((sentence) => /[a-z]/i.test(sentence));

const countMatches = (text: string, needle: RegExp): number => (text.match(new RegExp(needle.source, "giu")) ?? []).length;

const DASHES = /[—–]|(?<=\S ?)--(?= ?\S)/g;

const ARTICLES = new Set(["the", "a", "an"]);

const firstWord = (sentence: string): string => wordsOf(sentence.replace(/^[^a-z0-9]+/i, ""))[0] ?? "";

export function anaphoraRuns(narration: string, minimum = 3): number {
  let runs = 0;
  let previous = "";
  let length = 0;
  for (const sentence of sentencesOf(narration)) {
    const word = firstWord(sentence);
    if (word && !ARTICLES.has(word) && word === previous) length += 1;
    else { previous = word; length = 1; }
    if (length === minimum) runs += 1;
  }
  return runs;
}

const LIST_ITEM_WORDS = 4;
const LAST_ITEM_WORDS = 6;
const PLAIN_ITEM_WORDS = 2;
const CLAUSE_LEAD = /^(?:but|yet|so|then|though|although|because|while|when|as|if|until|since|where|which|who)\b/i;

const itemWords = (segment: string): number => wordsOf(segment).length;

const isItem = (segment: string | undefined, limit: number): segment is string =>
  segment !== undefined && itemWords(segment) >= 1 && itemWords(segment) <= limit && !CLAUSE_LEAD.test(segment);

const oxfordAt = (segments: readonly string[], index: number): boolean => {
  const third = segments[index + 2];
  return isItem(segments[index + 1], LIST_ITEM_WORDS) && third !== undefined && /^(?:and|or) \S/i.test(third)
    && itemWords(third) - 1 <= LAST_ITEM_WORDS && !isItem(segments[index + 3], LIST_ITEM_WORDS);
};

const plainAt = (segments: readonly string[], index: number): boolean => {
  const middle = segments[index + 1];
  if (middle === undefined || segments[index + 2] !== undefined || CLAUSE_LEAD.test(middle)) return false;
  const parts = middle.split(/ (?:and|or) /i);
  return parts.length === 2 && isItem(segments[index], LIST_ITEM_WORDS) && isItem(parts[0], PLAIN_ITEM_WORDS) && isItem(parts[1], PLAIN_ITEM_WORDS);
};

export function tricolons(narration: string): number {
  let found = 0;
  for (const sentence of sentencesOf(foldTerm(narration))) {
    const segments = sentence.replace(/[.!?…]+$/, "").split(/\s*,\s*/).map((segment) => segment.trim());
    for (let index = 0; index + 1 < segments.length; index += 1) {
      if (itemWords(segments[index]) < 1 || (index > 0 && isItem(segments[index - 1], LIST_ITEM_WORDS))) continue;
      if (oxfordAt(segments, index) || plainAt(segments, index)) { found += 1; index += 2; }
    }
  }
  return found;
}

export function stagedEnding(narration: string, listed: readonly RegExp[]): boolean {
  const last = sentencesOf(narration).at(-1);
  if (!last || !last.endsWith("?")) return false;
  const folded = foldTerm(last).toLowerCase();
  return /\byou\b/.test(folded) && !listed.some((needle) => new RegExp(needle.source, "iu").test(folded));
}

const ECHO_GRAM = 4;

const grams = (words: readonly string[], size: number): Set<string> => {
  const out = new Set<string>();
  for (let start = 0; start + size <= words.length; start += 1) out.add(words.slice(start, start + size).join(" "));
  return out;
};

export function playerEcho(narration: string, player: string): number {
  const own = grams(wordsOf(player), ECHO_GRAM);
  if (!own.size) return 0;
  const seen = grams(wordsOf(narration), ECHO_GRAM);
  return [...own].filter((gram) => seen.has(gram)).length;
}

const RETELL_VERBS = [
  "ask", "say", "tell", "suggest", "offer", "explain", "reply", "answer", "mention", "insist", "declare", "announce",
  "admit", "demand", "propose", "wonder", "inquire", "request", "claim", "promise", "point out", "call out",
];

const verbForms = (verb: string): string[] => {
  const [head, ...rest] = verb.split(" ");
  const tail = rest.length ? ` ${rest.join(" ")}` : "";
  const stem = head.endsWith("e") ? head.slice(0, -1) : head;
  const irregular: Record<string, string[]> = { say: ["says", "said"], tell: ["tells", "told"], reply: ["replies", "replied"] };
  const forms = irregular[head] ?? [`${head}s`, `${stem}ed`];
  return [head, ...forms].map((form) => `${form}${tail}`);
};

export const RETELL_CUE = new RegExp(`\\byou (?:(?:[a-z',]+ ){1,8}?and )?(?:\\w+ly |just |had |have |'ve )?(?:${RETELL_VERBS.flatMap(verbForms).join("|")})\\b`, "u");

const RETELL_STOP = new Set([
  "a", "an", "the", "and", "or", "but", "if", "of", "to", "in", "on", "at", "for", "with", "from", "by", "as", "into", "about",
  "is", "are", "was", "were", "be", "been", "am", "do", "does", "did", "have", "has", "had", "will", "would", "can", "could",
  "i", "me", "my", "you", "your", "we", "us", "our", "he", "him", "his", "she", "her", "it", "its", "they", "them", "their",
  "this", "that", "these", "those", "there", "here", "what", "who", "how", "why", "when", "where", "not", "no", "yes", "so",
  "just", "then", "up", "out", "all", "any", "some", "too", "very", "oh", "well", "now", "i'm", "it's", "don't", "you're",
  ...RETELL_VERBS.flatMap(verbForms),
]);

const RETELL_SHARED_WORDS = 3;

const contentWords = (text: string): Set<string> => new Set(wordsOf(text).filter((word) => word.length > 2 && !RETELL_STOP.has(word)));

export function retoldSentences(text: string, player: string): number {
  const own = contentWords(player);
  const ownGrams = grams(wordsOf(player), ECHO_GRAM);
  if (!own.size) return 0;
  const narration = narrationOf(text);
  let found = 0;
  for (const match of narration.matchAll(/[^.!?…\n]+[.!?…]*/g)) {
    if (!RETELL_CUE.test(foldTerm(match[0]).toLowerCase())) continue;
    const raw = text.slice(match.index ?? 0, (match.index ?? 0) + match[0].length);
    const shared = [...contentWords(raw)].filter((word) => own.has(word)).length;
    const gram = [...grams(wordsOf(raw), ECHO_GRAM)].some((entry) => ownGrams.has(entry));
    if (shared >= RETELL_SHARED_WORDS || gram) found += 1;
  }
  return found;
}

export interface ProseContext {
  player?: string;
}

export interface ProseCounts {
  words: number;
  narrationWords: number;
  counts: Record<ProseFamily, number>;
}

const zero = (): Record<ProseFamily, number> => Object.fromEntries(PROSE_FAMILIES.map((family) => [family, 0])) as Record<ProseFamily, number>;

const needlesOf = (id: string): readonly RegExp[] => NEEDLE_FAMILIES.find((family) => family.id === id)?.needles ?? [];

export function measureProse(text: string, context: ProseContext = {}): ProseCounts {
  const narration = narrationOf(text);
  const folded = foldTerm(narration).toLowerCase();
  const counts = zero();
  for (const family of NEEDLE_FAMILIES) counts[family.id as ProseFamily] = family.needles.reduce((sum, needle) => sum + countMatches(folded, needle), 0);
  counts.dash = (narration.match(DASHES) ?? []).length;
  if (stagedEnding(narration, needlesOf("staged-question"))) counts["staged-question"] += 1;
  counts.tricolon = tricolons(narration);
  counts.anaphora = anaphoraRuns(narration);
  counts["player-echo"] = context.player ? playerEcho(narration, context.player) : 0;
  counts.retold = context.player ? retoldSentences(text, context.player) : 0;
  return { words: wordsOf(text).length, narrationWords: wordsOf(narration).length, counts };
}

export interface ProseTally {
  version: number;
  texts: number;
  words: number;
  narrationWords: number;
  totals: Record<ProseFamily, number>;
  textsWithHit: Record<ProseFamily, number>;
  per1000: Record<ProseFamily, number | null>;
}

const rate = (count: number, words: number): number | null => (words > 0 ? Number(((count / words) * 1000).toFixed(3)) : null);

export function tallyProse(list: readonly ProseCounts[]): ProseTally {
  const totals = zero();
  const textsWithHit = zero();
  let words = 0;
  let narrationWords = 0;
  for (const entry of list) {
    words += entry.words;
    narrationWords += entry.narrationWords;
    for (const family of PROSE_FAMILIES) {
      totals[family] += entry.counts[family];
      if (entry.counts[family] > 0) textsWithHit[family] += 1;
    }
  }
  const per1000 = Object.fromEntries(PROSE_FAMILIES.map((family) => [family, rate(totals[family], narrationWords)])) as Record<ProseFamily, number | null>;
  return { version: PROSE_MEASURES_VERSION, texts: list.length, words, narrationWords, totals, textsWithHit, per1000 };
}

export function topFamilies(tally: ProseTally, count = 2, skip: readonly ProseFamily[] = CONTEXT_FAMILIES): ProseFamily[] {
  return PROSE_FAMILIES.filter((family) => !skip.includes(family) && tally.totals[family] > 0)
    .sort((left, right) => tally.totals[right] - tally.totals[left] || PROSE_FAMILIES.indexOf(left) - PROSE_FAMILIES.indexOf(right))
    .slice(0, count);
}

export interface OpenerVariety {
  texts: number;
  distinct: number;
  ratio: number | null;
}

export function openerVariety(texts: readonly string[], size = 2): OpenerVariety {
  const openers = texts.map((text) => wordsOf(text).slice(0, size).join(" ")).filter(Boolean);
  const distinct = new Set(openers).size;
  return { texts: openers.length, distinct, ratio: openers.length ? Number((distinct / openers.length).toFixed(3)) : null };
}

export function diffTallies(a: ProseTally, b: ProseTally): Record<ProseFamily, number | null> {
  return Object.fromEntries(PROSE_FAMILIES.map((family) => {
    const left = a.per1000[family];
    const right = b.per1000[family];
    return [family, left === null || right === null ? null : Number((right - left).toFixed(3))];
  })) as Record<ProseFamily, number | null>;
}
