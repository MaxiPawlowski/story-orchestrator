import { CROSS_VOICE_MIN_KEPT, compileParties, replyVoicing, type CompiledParty, type VoiceParty } from "./crossVoice";

export interface ActedTrim {
  text: string;
  parties: string[];
  sentences: number;
  removed: number;
}

const QUOTE = /["“”]/u;
const WRAPPED = /^([ \t>]*)(\*?)([^*]*?)(\*?)([ \t]*)$/u;
const SENTENCE_BREAK = /(?<=[.!?…])\s+(?=\p{Lu})/u;
const SETTING_WORDS = ["Behind", "Beside", "Upstairs", "Downstairs", "Across", "Further", "Farther", "Nearby", "Ahead", "Above", "Below", "At", "In", "On",
  "Near", "By", "With", "Without", "Outside", "Inside", "Meanwhile", "Now", "Then", "After", "Before", "Back", "Along", "Over", "Under", "Beyond", "Among",
  "Around", "Against", "Through"];
const SETTING = new RegExp(`^(?:${SETTING_WORDS.join("|")})(?![\\p{L}])[^,;.!?]{0,40},[ \\t]+`, "u");
const PRONOUN = /^(?:He|She|They|His|Her|Their)(?![\p{L}])/u;
const BODY = new Set(["head", "eyes", "eye", "gaze", "face", "hand", "hands", "fingers", "shoulders", "shoulder", "jaw", "lips", "mouth", "brow", "brows",
  "expression", "grin", "smile", "posture", "grip", "breath", "ears", "chin", "arms", "arm", "stance", "attention", "interest", "glance", "look", "laugh",
  "nod", "frown", "cheeks", "knuckles", "feet", "steps", "footsteps", "hair", "body", "back", "fists", "fist"]);
const POSITION = new Set(["is", "are", "was", "were", "stands", "stand", "stood", "sits", "sit", "sat", "waits", "wait", "waited", "remains", "remain",
  "stays", "stay", "lies", "lie", "rides", "ride", "rode", "walks", "walk", "walked", "follows", "follow", "followed"]);
const WORD = /[\p{L}'’-]+/gu;

const after = (sentence: string, entry: CompiledParty): string | null => {
  const match = entry.lead.exec(sentence);
  return match ? sentence.slice(match[0].length) : null;
};

const possessive = (rest: string): boolean => {
  const tail = /^['’]s[ \t]+(.*)$/su.exec(rest);
  if (!tail) return false;
  return (tail[1].match(WORD) ?? []).slice(0, 3).some((word) => BODY.has(word.toLowerCase()));
};

const placedOnly = (sentence: string, rest: string, compiled: readonly CompiledParty[]): boolean => {
  if (/[,;:—–]/u.test(sentence)) return false;
  let words = rest.trim();
  const pair = /^and[ \t]+/u.exec(words);
  if (pair) {
    const next = compiled.map((entry) => after(words.slice(pair[0].length), entry)).find((value) => value !== null);
    if (next === undefined || next === null) return false;
    words = next.trim();
  }
  const verb = words.match(WORD)?.[0]?.toLowerCase();
  return verb !== undefined && POSITION.has(verb);
};

const subjectOf = (sentence: string, compiled: readonly CompiledParty[]): string | null => {
  for (const text of [sentence, sentence.replace(SETTING, "")]) {
    for (const entry of compiled) {
      const rest = after(text, entry);
      if (rest === null) continue;
      if (/^['’]s(?![\p{L}])/u.test(rest)) {
        if (possessive(rest)) return entry.party.id;
        continue;
      }
      return placedOnly(text, rest, compiled) ? null : entry.party.id;
    }
  }
  return null;
};

interface LinePlan {
  kept: string;
  dropped: number;
  parties: string[];
  endsCut: string | null;
}

const planLine = (line: string, compiled: readonly CompiledParty[], carried: string | null): LinePlan | null => {
  if (QUOTE.test(line)) return null;
  const wrap = WRAPPED.exec(line);
  if (!wrap || wrap[2] !== wrap[4] || !wrap[3].trim()) return null;
  const sentences = wrap[3].trim().split(SENTENCE_BREAK);
  const keep: string[] = [];
  const parties: string[] = [];
  let last = carried;
  let cut: string | null = null;
  for (const sentence of sentences) {
    const subject = subjectOf(sentence, compiled) ?? (last && PRONOUN.test(sentence) ? last : null);
    if (subject) {
      parties.push(subject);
      last = subject;
      cut = subject;
    } else {
      keep.push(sentence);
      last = null;
      cut = null;
    }
  }
  if (!parties.length) return { kept: line, dropped: 0, parties, endsCut: null };
  const kept = keep.length ? `${wrap[1]}${wrap[2]}${keep.join(" ")}${wrap[4]}${wrap[5]}` : "";
  return { kept, dropped: parties.length, parties, endsCut: cut };
};

export const trimActedSentences = (text: string, self: readonly string[], others: readonly VoiceParty[], minKept: number = CROSS_VOICE_MIN_KEPT): ActedTrim | null => {
  const plain = text.replace(/\r\n/g, "\n");
  const members = others.filter((party) => !party.player);
  const speaking = new Set(replyVoicing(plain, self, members).lines.filter((entry) => entry.quote).map((entry) => entry.party));
  const compiled = compileParties(self, members.filter((party) => !speaking.has(party.id)));
  if (!compiled.length) return null;
  const lines = plain.split("\n");
  const out: string[] = [];
  const parties = new Set<string>();
  let sentences = 0;
  let carried: string | null = null;
  for (const line of lines) {
    if (!line.trim()) {
      out.push(line);
      continue;
    }
    const plan = planLine(line, compiled, carried);
    if (!plan) {
      out.push(line);
      carried = null;
      continue;
    }
    plan.parties.forEach((party) => parties.add(party));
    sentences += plan.dropped;
    carried = plan.endsCut;
    if (plan.kept) out.push(plan.kept);
  }
  if (!sentences) return null;
  const rest = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return rest.replace(/[\s*_~>"“”]/gu, "").length < minKept ? null : { text: rest, parties: [...parties], sentences, removed: plain.length - rest.length };
};
