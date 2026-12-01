import { CROSS_VOICE_MIN_KEPT, compileParties, type CompiledParty, type VoiceParty } from "./crossVoice";

export interface WorldTrim {
  text: string;
  sentences: number;
  clauses: number;
  removed: number;
}

const QUOTE = /["“”]/u;
const WRAPPED = /^([ \t>]*)(\*?)([^*]*?)(\*?)([ \t]*)$/u;
const SENTENCE_BREAK = /(?<=[.!?…])\s+(?=\p{Lu})/u;
const WORD = /[\p{L}'’-]+/gu;
const CLAUSE_SPLIT = /[,;:—–]|\s(?:and|but|while|as|then)\s/u;
const CARRY = /^(?:It|Its)(?![\p{L}])/u;
const LEAD = /^(?:where|when|as|once|while|the moment|the instant)\s/iu;
const TAIL = /(?:,\s*|\s)(?:even as|just as|as|while|the moment|the instant|until|before|when)\s+(?=\S)/giu;
const ACTOR = new Set(["i", "we", "you", "he", "she", "they", "his", "her", "their", "my", "our", "your", "him", "them", "me", "us"]);
const SUBJECTS = new Set(["i", "we", "you", "he", "she", "they"]);
const OPENERS = new Set(["as", "when", "while", "before", "after", "if", "until", "once", "just", "even", "then", "now", "still", "but", "and", "so", "yet",
  "with", "without", "for", "from", "at", "in", "on", "by", "behind", "beside", "above", "below", "across", "through", "into", "onto", "over", "under", "around",
  "near", "every", "no", "not", "only", "somewhere", "whatever", "whoever", "what", "who", "where", "why", "how", "though", "although", "because", "since", "whether",
  "nothing", "none", "everyone", "everything", "all", "this", "that", "these", "those", "to", "of", "out", "up", "down", "back", "again", "almost", "maybe", "perhaps",
  "it", "its", "there", "here"]);
const WORLD_VERBS = new Set([
  "strikes", "struck", "hits", "buries", "buried", "punches", "punched", "pierces", "pierced", "sinks", "sank", "sunk", "slams", "slammed", "cleaves", "cleaved",
  "bites", "splits", "shatters", "shattered", "crunches", "crunched", "connects", "connected", "lands", "landed", "tears", "tore", "rips", "ripped", "severs",
  "severed", "smashes", "smashed", "crushes", "crushed", "impales", "impaled", "skewers", "skewered",
  "staggers", "staggered", "stumbles", "stumbled", "collapses", "collapsed", "crumples", "crumpled", "falls", "fell", "topples", "toppled", "sags", "sagged",
  "slumps", "slumped", "dies", "died", "dissolves", "dissolved", "explodes", "exploded", "erupts", "erupted", "sprays", "sprayed", "spurts", "spurted", "gushes",
  "gushed", "reels", "reeled", "convulses", "convulsed", "spasms", "spasmed",
  "rounds", "rounded", "appears", "appeared", "emerges", "emerged", "bursts", "pours", "poured", "spills", "spilled", "scrambles", "scrambled", "swarms",
  "swarmed", "charges", "charged", "lunges", "lunged", "rushes", "rushed", "arrives", "arrived", "enters", "entered", "surges", "surged",
  "becomes", "became", "transforms", "transformed", "melts", "melted", "crumbles", "crumbled", "withers", "withered", "blooms", "bloomed", "begins", "began",
  "emerge", "appear", "arrive", "enter", "surge", "swarm", "scramble", "pour", "spill", "collapse", "stagger", "stumble", "topple", "crumble", "dissolve",
  "explode", "erupt", "die", "burst",
]);
const BODY = new Set(["head", "eyes", "eye", "gaze", "face", "hand", "hands", "fingers", "shoulders", "shoulder", "jaw", "lips", "mouth", "brow", "brows",
  "expression", "grin", "smile", "posture", "grip", "breath", "ears", "chin", "arms", "arm", "stance", "attention", "glance", "look", "laugh", "voice",
  "nod", "frown", "cheeks", "knuckles", "feet", "foot", "steps", "footsteps", "hair", "body", "back", "fists", "fist", "muscles", "heart", "legs", "leg", "knees",
  "words", "response", "reply", "tone", "focus", "mind", "thoughts"]);
const MIN_LEFT_WORDS = 3;

const fold = (word: string) => word.toLowerCase().replace(/’/g, "'");

export const isWorldVerb = (word: string): boolean => WORLD_VERBS.has(fold(word));

const wordsOf = (text: string): string[] => text.match(WORD) ?? [];

const partyAt = (words: readonly string[], index: number, names: readonly CompiledParty[]): boolean => {
  const rest = words.slice(index).join(" ");
  return names.some((entry) => entry.lead.test(rest));
};

const thingOf = (words: readonly string[], index: number): boolean =>
  /['’]s$/u.test(words[index]) && words[index + 1] !== undefined && !BODY.has(fold(words[index + 1])) && !BODY.has(fold(words[index + 2] ?? ""));

const hasActor = (words: readonly string[], names: readonly CompiledParty[], from = 0): boolean =>
  words.some((word, index) => index >= from && (ACTOR.has(fold(word)) || (partyAt(words, index, names) && !thingOf(words, index))));

const actorClause = (text: string, names: readonly CompiledParty[]): boolean => text.split(CLAUSE_SPLIT).slice(1).some((clause) => {
  const words = wordsOf(clause);
  if (!words.length) return false;
  return SUBJECTS.has(fold(words[0])) || (partyAt(words, 0, names) && !thingOf(words, 0));
});

const worldClause = (text: string, names: readonly CompiledParty[]): boolean => {
  const words = wordsOf(text);
  if (!words.length || ACTOR.has(fold(words[0])) || OPENERS.has(fold(words[0]))) return false;
  const verb = words.findIndex(isWorldVerb);
  if (verb < 0 || hasActor(words.slice(0, verb), names)) return false;
  return !actorClause(text, names);
};

const tailSubject = (text: string, names: readonly CompiledParty[]): boolean => {
  const words = wordsOf(text);
  const first = words[0] ? fold(words[0]) : "";
  if (!first || first === "it" || ACTOR.has(first) || (OPENERS.has(first) && first !== "its")) return false;
  return words.findIndex(isWorldVerb) >= 1 && !hasActor(words, names);
};

type SentencePlan = { kind: "drop" } | { kind: "keep" } | { kind: "shorten"; text: string };

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const actorFirst = (words: readonly string[], names: readonly CompiledParty[]) =>
  words.length > 0 && ((partyAt(words, 0, names) && !thingOf(words, 0)) || SUBJECTS.has(fold(words[0])));

const leadCut = (sentence: string, names: readonly CompiledParty[]): string | null => {
  for (const match of sentence.matchAll(/[,;—–]/gu)) {
    const comma = match.index ?? 0;
    const rest = sentence.slice(comma + 1).trim();
    if (!actorFirst(wordsOf(rest), names)) continue;
    return tailSubject(sentence.slice(0, comma).replace(LEAD, ""), names) ? capital(rest) : null;
  }
  return null;
};

const tailCut = (sentence: string, names: readonly CompiledParty[]): string | null => {
  for (const match of sentence.matchAll(TAIL)) {
    const at = match.index ?? 0;
    const head = sentence.slice(0, at).trim();
    const tail = sentence.slice(at + match[0].length).replace(/[.!?…]+$/u, "");
    if (wordsOf(head).length < MIN_LEFT_WORDS || /[,;:—–]/u.test(tail) || !tailSubject(tail, names) || hasActor(wordsOf(tail), names, 1)) continue;
    const end = /[.!?…]+$/u.exec(sentence)?.[0] ?? ".";
    return `${head.replace(/[,;:—–\s]+$/u, "")}${end}`;
  }
  return null;
};

const planSentence = (sentence: string, names: readonly CompiledParty[], carried: boolean): SentencePlan => {
  if (LEAD.test(sentence)) {
    const cut = leadCut(sentence, names);
    if (cut) return { kind: "shorten", text: cut };
    const comma = sentence.search(/[,;—–]/u);
    if (comma > 0 && !hasActor(wordsOf(sentence.slice(0, comma)), names) && worldClause(sentence.slice(comma + 1).trim(), names)) return { kind: "drop" };
  } else if (worldClause(sentence, names) || (carried && CARRY.test(sentence))) {
    return { kind: "drop" };
  }
  const tail = tailCut(sentence, names);
  return tail ? { kind: "shorten", text: tail } : { kind: "keep" };
};

interface LinePlan {
  kept: string;
  dropped: number;
  shortened: number;
  endsCut: boolean;
}

const planLine = (line: string, names: readonly CompiledParty[], carried: boolean): LinePlan | null => {
  if (QUOTE.test(line)) return null;
  const wrap = WRAPPED.exec(line);
  if (!wrap || wrap[2] !== wrap[4] || !wrap[3].trim()) return null;
  const keep: string[] = [];
  let dropped = 0;
  let shortened = 0;
  let last = carried;
  for (const sentence of wrap[3].trim().split(SENTENCE_BREAK)) {
    const plan = planSentence(sentence, names, last);
    last = plan.kind === "drop";
    if (plan.kind === "drop") dropped += 1;
    else if (plan.kind === "shorten") {
      shortened += 1;
      keep.push(plan.text);
    } else keep.push(sentence);
  }
  if (!dropped && !shortened) return { kept: line, dropped, shortened, endsCut: false };
  return { kept: keep.length ? `${wrap[1]}${wrap[2]}${keep.join(" ")}${wrap[4]}${wrap[5]}` : "", dropped, shortened, endsCut: last };
};

export const trimWorldSentences = (text: string, self: readonly string[], others: readonly VoiceParty[], minKept: number = CROSS_VOICE_MIN_KEPT): WorldTrim | null => {
  const plain = text.replace(/\r\n/g, "\n");
  const names = [...compileParties([], [{ id: "self", names: self }]), ...compileParties(self, others)];
  const out: string[] = [];
  let sentences = 0;
  let clauses = 0;
  let carried = false;
  for (const line of plain.split("\n")) {
    if (!line.trim()) {
      out.push(line);
      continue;
    }
    const plan = planLine(line, names, carried);
    if (!plan) {
      out.push(line);
      carried = false;
      continue;
    }
    sentences += plan.dropped;
    clauses += plan.shortened;
    carried = plan.endsCut;
    if (plan.kept) out.push(plan.kept);
  }
  if (!sentences && !clauses) return null;
  const rest = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return rest.replace(/[\s*_~>"“”]/gu, "").length < minKept ? null : { text: rest, sentences, clauses, removed: plain.length - rest.length };
};
