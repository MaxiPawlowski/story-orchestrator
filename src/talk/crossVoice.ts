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

export const SPEECH_VERBS = ["said|says|asked|asks|replied|replies|answered|answers|whispered|whispers|muttered|mutters|murmured|murmurs|called|calls",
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

export interface CompiledParty {
  party: VoiceParty;
  header: RegExp;
  lead: RegExp;
  mention: RegExp;
  quoted: RegExp;
  leading: RegExp;
  voiced: RegExp;
}

const alternation = (names: readonly string[]) => [...names].sort((a, b) => b.length - a.length).map((name) => escapePattern(name).replace(/ /g, "\\s+")).join("|");

const compile = (party: VoiceParty, self: ReadonlySet<string>): CompiledParty | null => {
  const names = party.names.filter((name) => !self.has(name.toLowerCase()));
  if (!names.length) return null;
  const who = `(?:${alternation(names)})`;
  return {
    party,
    mention: new RegExp(`(?<![\\p{L}\\p{N}])${who}(?![\\p{L}\\p{N}])`, "gu"),
    lead: new RegExp(`^${who}(?![\\p{L}\\p{N}])`, "u"),
    header: new RegExp(`^[ \\t>*_~\\[(]*${who}(?![\\p{L}\\p{N}])[ \\t*_\\])]*:(?!\\/)`, "mu"),
    quoted: new RegExp(`[,.!?\\u2026\\u2014\\u2013-][*_]*["\\u201D][*_]*[ \\t]+${who}[ \\t]+(?:${SPEECH_VERBS})(?![\\p{L}])`, "u"),
    leading: new RegExp(`(?<![\\p{L}\\p{N}])${who}[ \\t]+(?:${SPEECH_VERBS})[,:]?[ \\t]*[*_]*["\\u201C]`, "u"),
    voiced: new RegExp(`(?<![\\p{L}\\p{N}])${who}['\\u2019]s[ \\t]+voice(?![\\p{L}])`, "u"),
  };
};

export const compileParties = (self: readonly string[], others: readonly VoiceParty[]): CompiledParty[] => {
  const own = new Set(self.flatMap((name) => partyNames(name)).map((name) => name.toLowerCase()));
  return others.map((party) => compile(party, own)).filter((entry): entry is CompiledParty => entry !== null);
};

const firstMatch = (pattern: RegExp, text: string): number => {
  const match = pattern.exec(text);
  return match ? match.index : -1;
};

export const crossVoiceHits = (text: string, self: readonly string[], others: readonly VoiceParty[]): CrossVoiceHit[] => {
  const plain = text.replace(/\r\n/g, "\n");
  const hits: CrossVoiceHit[] = [];
  for (const entry of compileParties(self, others)) {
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

const neighbour = (lines: readonly string[], index: number, step: number): number => {
  let at = index + step;
  while (at >= 0 && at < lines.length && !lines[at].trim()) at += step;
  return at;
};

const sameBeat = (lines: readonly string[], voiced: readonly VoicedLine[], drop: Set<number>) => {
  const queue = [...drop];
  for (let index = queue.shift(); index !== undefined; index = queue.shift()) {
    const party = voiced.find((entry) => entry.line === index)?.party;
    for (const step of [-1, 1]) {
      const next = neighbour(lines, index, step);
      const entry = voiced.find((candidate) => candidate.line === next);
      if (!entry || entry.quote || entry.party !== party || drop.has(next)) continue;
      drop.add(next);
      queue.push(next);
    }
  }
};

export const NAMED_SHAPES: ReadonlySet<VoicingShape> = new Set(["named"]);

export const QUOTE_SHAPES: ReadonlySet<VoicingShape> = new Set(["named", "led", "pronoun", "carried"]);

export const trimSaidLines = (
  text: string, self: readonly string[], others: readonly VoiceParty[], shapes: ReadonlySet<VoicingShape> = NAMED_SHAPES, minKept: number = CROSS_VOICE_MIN_KEPT,
): CrossVoiceTrim | null => {
  const plain = text.replace(/\r\n/g, "\n");
  const voiced = replyVoicing(plain, self, others).lines;
  const quoted = voiced.filter((entry) => entry.quote && shapes.has(entry.shape));
  if (!quoted.length) return null;
  const lines = plain.split("\n");
  const drop = new Set(quoted.map((entry) => entry.line));
  sameBeat(lines, voiced, drop);
  const first = quoted[0];
  const at = lines.slice(0, first.line).reduce((sum, line) => sum + line.length + 1, 0);
  const hit: CrossVoiceHit = { kind: "said", party: first.party, player: others.some((party) => party.id === first.party && party.player === true), at };
  const rest = lines.filter((_, index) => !drop.has(index)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return visibleLength(rest) < minKept ? null : { text: rest, hit, removed: plain.length - rest.length, cut: "said" };
};

export type VoicingShape = "header" | "named" | "led" | "pronoun" | "carried" | "action";

export interface VoicedLine {
  line: number;
  party: string;
  shape: VoicingShape;
  quote: boolean;
}

export interface ReplyVoicing {
  lines: VoicedLine[];
  quoted: string[];
  acted: string[];
}

const LEAD = /^[ \t>*_~]*["“]?[ \t*_]*(\p{Lu}[\p{L}'’-]*)/u;
const QUOTE_FIRST = /^[ \t>*_~]*["“]/u;
const PRONOUN_LEAD = /^[ \t>*_~]*(?:He|She|They)(?![\p{L}])/u;
const PRONOUN_VERBS = `${SPEECH_VERBS}|speaks|spoke|chuckles|chuckled|snorts|snorted|grins|grinned`;
const PRONOUN_SAID = new RegExp(`(?<![\\p{L}])(?:(?:he|she|they)[ \\t]+(?:${PRONOUN_VERBS})|(?:his|her|their)[ \\t]+(?:voice|tone|words))(?![\\p{L}])`, "iu");
const OTHER_SPEAKER = `(?:(?:[Yy]ou|I)[ \\t]+\\p{L}+|(?:\\p{Lu}[\\p{L}'\\u2019-]+|(?:a|an|the)[ \\t]+\\p{L}+)[ \\t]+(?:${SPEECH_VERBS})(?![\\p{L}]))`;
const OTHER_SAID = new RegExp(`["\\u201D](?![\\p{L}\\p{N}])[^"\\u201C]*?${OTHER_SPEAKER}`, "u");

const ownHeader = (self: readonly string[]): RegExp | null => {
  const names = self.map((name) => name.trim()).filter(Boolean).map((name) => escapePattern(name).replace(/ /g, "\\s+"));
  return names.length ? new RegExp(`^[ \\t>*_~]*(?:${names.join("|")})[ \\t*_]*:[ \\t]*`, "u") : null;
};

const leadsWith = (line: string, entry: CompiledParty): boolean => {
  const lead = LEAD.exec(line);
  return lead ? entry.lead.test(line.slice(lead.index + lead[0].length - lead[1].length)) : false;
};

const SENTENCE_END = /[.!?…]["”*_]*\s+(?=["“*_]*\p{Lu})/gu;

const nearFrom = (line: string, at: number): number => {
  const ends = [...line.slice(0, at).matchAll(SENTENCE_END)].map((match) => match.index + match[0].length);
  return ends.length >= 2 ? ends[ends.length - 2] : 0;
};

const lastMentioned = (line: string, compiled: readonly CompiledParty[], from = 0): string | null => {
  const quoteAt = line.search(QUOTE);
  const before = quoteAt > 0 ? line.slice(0, quoteAt) : line;
  let best: { id: string; at: number } | null = null;
  for (const entry of compiled) {
    for (const match of before.matchAll(entry.mention)) if (match.index >= from && (!best || match.index > best.at)) best = { id: entry.party.id, at: match.index };
  }
  return best?.id ?? null;
};

const visible = (line: string) => line.replace(/[\s*_~>"“”]/gu, "").length > 0;

export const replyVoicing = (text: string, self: readonly string[], others: readonly VoiceParty[]): ReplyVoicing => {
  const compiled = compileParties(self, others);
  const own = ownHeader(self);
  const ownSaid = compile({ id: "self", names: self.flatMap((name) => partyNames(name)) }, new Set());
  const lines = text.replace(/\r\n/g, "\n").split("\n").map((line) => (own ? line.replace(own, "") : line));
  const found: VoicedLine[] = [];
  let subject: string | null = null;
  lines.forEach((line, index) => {
    if (!visible(line)) return;
    const quote = QUOTE.test(line);
    if (quote && ownSaid && (ownSaid.quoted.test(line) || ownSaid.leading.test(line))) {
      subject = null;
      return;
    }
    const header = compiled.find((entry) => entry.header.test(line));
    const named = quote ? compiled.find((entry) => entry.quoted.test(line) || entry.leading.test(line) || entry.voiced.test(line)) : undefined;
    const led = compiled.find((entry) => leadsWith(line, entry));
    const hit = header ?? named ?? led;
    if (hit) {
      subject = hit.party.id;
      found.push({ line: index, party: hit.party.id, shape: header ? "header" : named ? "named" : quote ? "led" : "action", quote });
      return;
    }
    if (quote && OTHER_SAID.test(line)) {
      subject = null;
      return;
    }
    const pronoun = PRONOUN_LEAD.test(line) || (quote && PRONOUN_SAID.test(line));
    const quoteFirst = QUOTE_FIRST.test(line);
    const mentioned = quoteFirst ? null : lastMentioned(line, compiled);
    const who = mentioned ?? subject;
    const near = quote ? nearFrom(line, line.search(QUOTE)) : 0;
    const speaker = near ? lastMentioned(line, compiled, near) : who;
    if (quote && speaker && pronoun) found.push({ line: index, party: speaker, shape: "pronoun", quote });
    else if (!quote && who && PRONOUN_LEAD.test(line)) found.push({ line: index, party: who, shape: "action", quote });
    else if (quote && subject && quoteFirst) found.push({ line: index, party: subject, shape: "carried", quote });
    subject = mentioned ?? (pronoun || quoteFirst ? subject : null);
  });
  const parties = (pick: (entry: VoicedLine) => boolean) => [...new Set(found.filter(pick).map((entry) => entry.party))];
  return { lines: found, quoted: parties((entry) => entry.quote), acted: parties((entry) => !entry.quote) };
};
