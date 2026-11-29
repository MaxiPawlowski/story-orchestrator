export interface VoiceParty {
  id: string;
  names: readonly string[];
  player?: boolean;
}

export type CrossVoiceKind = "header" | "said";

export interface CrossVoiceHit {
  kind: CrossVoiceKind;
  party: string;
  player: boolean;
  at: number;
}

export type CrossVoiceCut = "tail" | "lead" | "said";

export interface CrossVoiceTrim {
  text: string;
  hit: CrossVoiceHit;
  removed: number;
  cut: CrossVoiceCut;
}

export const CROSS_VOICE_MIN_KEPT = 40;

const SPEECH_VERBS = ["said|says|asked|asks|replied|replies|answered|answers|whispered|whispers|muttered|mutters|murmured|murmurs|called|calls",
  "shouted|shouts|added|adds|snapped|snaps|growled|growls|laughed|laughs|sighed|sighs|continued|continues|offered|offers|insisted|insists|retorted|retorts",
  "reported|reports|barked|barks|roared|roars|bellowed|bellows|yelled|yells|cried|cries|hissed|hisses|rasped|rasps|warned|warns|ordered|orders"].join("|");

const TITLES = new Set(["the", "and", "von", "van", "del", "der", "des", "sir", "lord", "lady", "dame", "captain", "king", "queen", "prince", "princess",
  "master", "mistress", "father", "mother", "brother", "sister", "doctor", "miss", "mrs", "old", "young", "saint", "elder"]);

const givenName = (word: string) => /^\p{Lu}[\p{L}'-]{2,}$/u.test(word) && !TITLES.has(word.toLowerCase());

const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const partyNames = (name: string, aliases: readonly string[] = []): string[] => {
  const full = name.trim();
  const words = full.split(/\s+/).filter(givenName);
  return [...new Set([full, ...aliases.map((alias) => alias.trim()), ...words].filter((value) => value.length >= 2))];
};

interface Compiled {
  party: VoiceParty;
  header: RegExp;
  quoted: RegExp;
  leading: RegExp;
  voiced: RegExp;
}

const alternation = (names: readonly string[]) => [...names].sort((a, b) => b.length - a.length).map((name) => escapePattern(name).replace(/ /g, "\\s+")).join("|");

const compile = (party: VoiceParty, self: ReadonlySet<string>): Compiled | null => {
  const names = party.names.filter((name) => !self.has(name.toLowerCase()));
  if (!names.length) return null;
  const who = `(?:${alternation(names)})`;
  return {
    party,
    header: new RegExp(`^[ \\t>*_~\\[(]*${who}(?![\\p{L}\\p{N}])[ \\t*_\\])]*:(?!\\/)`, "mu"),
    quoted: new RegExp(`[,.!?\\u2026\\u2014\\u2013-][*_]*["\\u201D][*_]*[ \\t]+${who}[ \\t]+(?:${SPEECH_VERBS})(?![\\p{L}])`, "u"),
    leading: new RegExp(`(?<![\\p{L}\\p{N}])${who}[ \\t]+(?:${SPEECH_VERBS})[,:]?[ \\t]*[*_]*["\\u201C]`, "u"),
    voiced: new RegExp(`(?<![\\p{L}\\p{N}])${who}['\\u2019]s[ \\t]+voice(?![\\p{L}])`, "u"),
  };
};

const compileAll = (self: readonly string[], others: readonly VoiceParty[]): Compiled[] => {
  const own = new Set(self.flatMap((name) => partyNames(name)).map((name) => name.toLowerCase()));
  return others.map((party) => compile(party, own)).filter((entry): entry is Compiled => entry !== null);
};

const firstMatch = (pattern: RegExp, text: string): number => {
  const match = pattern.exec(text);
  return match ? match.index : -1;
};

export const crossVoiceHits = (text: string, self: readonly string[], others: readonly VoiceParty[]): CrossVoiceHit[] => {
  const plain = text.replace(/\r\n/g, "\n");
  const hits: CrossVoiceHit[] = [];
  for (const entry of compileAll(self, others)) {
    const header = firstMatch(entry.header, plain);
    if (header >= 0) hits.push({ kind: "header", party: entry.party.id, player: entry.party.player === true, at: header });
    const said = [firstMatch(entry.quoted, plain), firstMatch(entry.leading, plain)].filter((at) => at >= 0);
    if (said.length) hits.push({ kind: "said", party: entry.party.id, player: entry.party.player === true, at: Math.min(...said) });
  }
  return hits.sort((a, b) => a.at - b.at);
};

const lineStart = (text: string, at: number) => {
  const start = text.lastIndexOf("\n", at - 1);
  return start < 0 ? 0 : start + 1;
};

const visibleLength = (text: string) => text.replace(/[\s*_~>"“”]/g, "").length;

const firstHeader = (text: string, self: readonly string[], others: readonly VoiceParty[]) => crossVoiceHits(text, self, others).find((entry) => entry.kind === "header");

const beforeHeader = (text: string, self: readonly string[], others: readonly VoiceParty[]): string => {
  const hit = firstHeader(text, self, others);
  return (hit ? text.slice(0, lineStart(text, hit.at)) : text).trim();
};

const DIALOGUE_LINE = /^[ \t>*_~]*["\u201C]/u;

const afterLeadBlock = (text: string, at: number): string => {
  const lines = text.slice(at).split("\n");
  let next = 1;
  while (next < lines.length && (!lines[next].trim() || DIALOGUE_LINE.test(lines[next]))) next += 1;
  return lines.slice(next).join("\n");
};

export const trimCrossVoice = (text: string, self: readonly string[], others: readonly VoiceParty[], minKept: number = CROSS_VOICE_MIN_KEPT): CrossVoiceTrim | null => {
  const plain = text.replace(/\r\n/g, "\n");
  const hit = firstHeader(plain, self, others);
  if (!hit) return null;
  const start = lineStart(plain, hit.at);
  const head = plain.slice(0, start);
  if (visibleLength(head)) {
    const kept = head.trimEnd();
    return visibleLength(kept) < minKept ? null : { text: kept, hit, removed: plain.length - kept.length, cut: "tail" };
  }
  const kept = beforeHeader(afterLeadBlock(plain, start), self, others);
  return visibleLength(kept) < minKept ? null : { text: kept, hit, removed: plain.length - kept.length, cut: "lead" };
};

const QUOTE = /["\u201C\u201D]/u;

const speaksIn = (line: string, entry: Compiled) => QUOTE.test(line) && (entry.quoted.test(line) || entry.leading.test(line) || entry.voiced.test(line));

export const trimSaidLines = (text: string, self: readonly string[], others: readonly VoiceParty[], minKept: number = CROSS_VOICE_MIN_KEPT): CrossVoiceTrim | null => {
  const plain = text.replace(/\r\n/g, "\n");
  const compiled = compileAll(self, others);
  if (!compiled.length) return null;
  let hit: CrossVoiceHit | null = null;
  let at = 0;
  const kept: string[] = [];
  for (const line of plain.split("\n")) {
    const entry = compiled.find((candidate) => speaksIn(line, candidate));
    if (entry) hit ??= { kind: "said", party: entry.party.id, player: entry.party.player === true, at };
    else kept.push(line);
    at += line.length + 1;
  }
  if (!hit) return null;
  const rest = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return visibleLength(rest) < minKept ? null : { text: rest, hit, removed: plain.length - rest.length, cut: "said" };
};
