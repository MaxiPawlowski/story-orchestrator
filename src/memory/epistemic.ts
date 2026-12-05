import { jaccardSimilarity } from "./similarity";
import { isLive, keepPinnedFrom, provenance as provenanceOf, type ProvenanceSource } from "./provenance";
import { EPISTEMIC_TAGS, generateMemoryId, type EpistemicEntry, type EpistemicTag, type ParsedEpistemicSignal } from "./types";
import { lastAffirmed } from "./innerVoice";
import { contentWords, restatesWords, RESTATE_MIN_SHARED_WORDS, sharedCount, wordOverlap } from "./words";

export const EPISTEMIC_MIN_LENGTH = 3;
export const EPISTEMIC_DEDUP_THRESHOLD = 0.6;
export const EPISTEMIC_CAP = 80;
export const EPISTEMIC_SUBJECT_CAP = 12;
export const EPISTEMIC_SECRET_CEILING = 80;
export const AFFIRMATION_CAP = 32;
const INTENT_SHARED_WORDS = 3;
const INTENT_OVERLAP = 0.5;

const PRIVATE_TAGS: EpistemicTag[] = ["knows", "suspects", "believes", "hiding", "intends"];

const normalize = (value: string): string => value.trim().toLowerCase();

// Every row a pass writes says where it came from, so a consumer can tell a live
// claim from one whose source message was rolled back.
function withProvenance(ctx: EpistemicSignalContext, pass: string) {
  return {
    provenance: provenanceOf({
      source: ctx.source ?? "extractor",
      messageId: ctx.messageId ?? -1,
      boundary: ctx.boundary,
      pass: ctx.pass ?? pass,
    }),
  };
}

export interface EpistemicSignalContext {
  boundary: number;
  messageId?: number;
  /** Which pass wrote it, e.g. "epistemic-pass" or "shared-read". */
  pass?: string;
  /** Where the claim came from. Everything the extraction pipeline writes is extractor-sourced. */
  source?: ProvenanceSource;
  told?: readonly ParsedEpistemicSignal[];
}

export interface ApplyEpistemicSignalsResult {
  entries: EpistemicEntry[];
  added: EpistemicEntry[];
  retired: EpistemicEntry[];
}

function sameClaim(existing: EpistemicEntry, signal: ParsedEpistemicSignal): boolean {
  if (existing.tag !== signal.tag) return false;
  if (normalize(existing.subject) !== normalize(signal.subject)) return false;
  if (signal.tag === "hiding" && normalize(existing.hiddenFrom ?? "") !== normalize(signal.hiddenFrom ?? "")) return false;
  if (jaccardSimilarity(existing.content, signal.content) >= EPISTEMIC_DEDUP_THRESHOLD) return true;
  if (signal.tag !== "intends") return false;
  const stored = contentWords(existing.content);
  const claim = contentWords(signal.content);
  return sharedCount(stored, claim) >= INTENT_SHARED_WORDS && wordOverlap(stored, claim) >= INTENT_OVERLAP;
}

const isDuplicate = (existing: EpistemicEntry, signal: ParsedEpistemicSignal): boolean => !existing.supersededBy && !existing.foldedInto && sameClaim(existing, signal);

const retiredFor = (existing: EpistemicEntry, signal: ParsedEpistemicSignal, messageId: number | undefined): boolean =>
  Boolean(existing.retiredAt) && (typeof messageId !== "number" || messageId <= (existing.retiredAt?.messageId ?? -1)) && sameClaim(existing, signal);

const subjectsOf = (subject: string): string[] => [normalize(subject), ...subject.split(/,|\band\b/i).map(normalize).filter(Boolean)];

const restatedBy = (existing: EpistemicEntry, signal: ParsedEpistemicSignal): boolean =>
  existing.tag === signal.tag && subjectsOf(existing.subject).includes(normalize(signal.subject))
  && (existing.tag !== "hiding" || normalize(existing.hiddenFrom ?? "") === normalize(signal.hiddenFrom ?? ""))
  && (sameClaim(existing, signal) || restatesWords(contentWords(existing.content), contentWords(signal.content)));

const unretirable = (entry: EpistemicEntry, signals: ParsedEpistemicSignal[]): boolean => signals.some((signal) => restatedBy(entry, signal));

const nameWords = (name: string): string[] => normalize(name).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3 && word !== "and");

const sameName = (left: string, right: string): boolean => nameWords(left).some((word) => nameWords(right).includes(word));

const keptFromWhom = (entry: EpistemicEntry): string | null => (entry.tag === "hiding" ? entry.hiddenFrom ?? null : entry.tag === "unaware" ? entry.subject : null);

export const toldAloud = (entry: EpistemicEntry, told: readonly ParsedEpistemicSignal[]): boolean => {
  const target = keptFromWhom(entry);
  return Boolean(target) && !entry.pinned && told.some((signal) => signal.tag === "knows" && sameName(target as string, signal.subject)
    && restatesWords(contentWords(entry.content), contentWords(signal.content)));
};

export function applyEpistemicSignals(
  entries: EpistemicEntry[],
  signals: ParsedEpistemicSignal[],
  ctx: EpistemicSignalContext,
  retireIds: string[] = [],
): ApplyEpistemicSignalsResult {
  const retireSet = new Set(retireIds);
  const marker = `retired@${ctx.boundary}`;
  const retired: EpistemicEntry[] = [];
  const kept: EpistemicEntry[] = [];
  entries.forEach((entry) => { if (ctx.told && !entry.supersededBy && toldAloud(entry, ctx.told)) retireSet.add(entry.id); });
  const next = entries.map((entry) => {
    if (retireSet.has(entry.id) && !entry.supersededBy && unretirable(entry, signals)) kept.push(entry);
    else if (retireSet.has(entry.id) && !entry.supersededBy) {
      const superseded = { ...entry, supersededBy: marker, retiredAt: { messageId: ctx.messageId ?? entry.messageId ?? 0, boundary: ctx.boundary } };
      retired.push(superseded);
      return superseded;
    }
    return { ...entry };
  });

  const added: EpistemicEntry[] = [];
  for (const signal of signals) {
    const content = signal.content.trim();
    if (content.length < EPISTEMIC_MIN_LENGTH) continue;
    const subject = signal.subject.trim();
    if (!subject) continue;
    const same = [...next, ...added].find((entry) => isDuplicate(entry, signal));
    if (same && signal.tag === "intends" && typeof ctx.messageId === "number" && ctx.messageId > lastAffirmed(same).messageId) {
      same.affirmedAt = [...(same.affirmedAt ?? []), { messageId: ctx.messageId, boundary: ctx.boundary }].slice(-AFFIRMATION_CAP);
    }
    if (same || kept.some((entry) => restatedBy(entry, signal)) || next.some((entry) => retiredFor(entry, signal, ctx.messageId))) continue;
    added.push({
      id: generateMemoryId(),
      ...withProvenance(ctx, `epistemic:${signal.tag}`),
      subject,
      tag: signal.tag,
      content,
      ...(signal.tag === "hiding" && signal.hiddenFrom ? { hiddenFrom: signal.hiddenFrom.trim() } : {}),
      createdAt: ctx.boundary,
      ...(typeof ctx.messageId === "number" ? { messageId: ctx.messageId } : {}),
    });
  }

  return { entries: [...next, ...added], added, retired };
}

// A quarantined row (its source message was rolled back, or a conflict it is part of
// is unresolved) is not knowledge any more. It stays in the store so the author can see and
// reconfirm it, and it reaches no prompt until then.
export function activeEpistemic(entries: EpistemicEntry[]): EpistemicEntry[] {
  return entries.filter((entry) => !entry.supersededBy && !entry.foldedInto && isLive(entry));
}

export function epistemicForSubject(entries: EpistemicEntry[], names: string[]): EpistemicEntry[] {
  const targets = new Set(names.map(normalize).filter(Boolean));
  return activeEpistemic(entries).filter((entry) => targets.has(normalize(entry.subject)));
}

const TAG_PHRASING: Record<EpistemicTag, string> = {
  knows: "You know",
  suspects: "You suspect",
  believes: "You believe",
  unaware: "You are unaware that",
  hiding: "You are concealing",
  intends: "You intend",
};

export function renderPrivateEpistemicBlock(entries: EpistemicEntry[], names: string[]): string {
  const mine = epistemicForSubject(entries, names).filter((entry) => PRIVATE_TAGS.includes(entry.tag));
  if (!mine.length) return "";
  const lines: string[] = [];
  for (const tag of PRIVATE_TAGS) {
    for (const entry of mine.filter((candidate) => candidate.tag === tag)) {
      const prefix = entry.tag === "hiding" && entry.hiddenFrom ? `${TAG_PHRASING.hiding} from ${entry.hiddenFrom}` : TAG_PHRASING[entry.tag];
      lines.push(`- ${prefix}: ${entry.content}`);
    }
  }
  return ["Your private knowledge (stay in character — never narrate what you conceal or do not know):", ...lines].join("\n");
}

export function attributedEpistemicLine(subject: string, entry: EpistemicEntry): string {
  switch (entry.tag) {
    case "knows": return `- ${subject} knows: ${entry.content}`;
    case "suspects": return `- ${subject} suspects ${entry.content}`;
    case "believes": return `- ${subject} believes ${entry.content}`;
    case "unaware": return `- ${subject} is unaware that ${entry.content}`;
    case "hiding": return entry.hiddenFrom ? `- ${subject} is concealing from ${entry.hiddenFrom}: ${entry.content}` : `- ${subject} is concealing: ${entry.content}`;
    case "intends": return `- ${subject} intends: ${entry.content}`;
  }
}

export function setEpistemicPinned(entries: EpistemicEntry[], id: string, pinned: boolean): EpistemicEntry[] {
  return entries.map((entry) => (entry.id === id ? { ...entry, pinned } : entry));
}

export function removeEpistemic(entries: EpistemicEntry[], id: string): EpistemicEntry[] {
  return entries.filter((entry) => entry.id !== id);
}

// Two things go: the beliefs the removed messages introduced, and the
// retirements those messages performed — a reveal rolled back must un-retire what it retired.
//
// A pinned row is KEPT as a record but its source is gone, so it is quarantined
// (`validity: "source-removed"`) and every consumer filters it out until the author reconfirms it.
// Keeping it injected instead — the old behaviour — put a private fact whose evidence had been
// edited away in front of the character it was meant to conceal from.
export function rollbackEpistemic(entries: EpistemicEntry[], messageId: number): EpistemicEntry[] {
  return entries
    .flatMap((entry) => keepPinnedFrom(entry, messageId))
    .map((entry) => {
      const affirmed = entry.affirmedAt?.filter((stamp) => stamp.messageId < messageId);
      const kept = affirmed ? { ...entry, affirmedAt: affirmed.length ? affirmed : undefined } : entry;
      if (!kept.retiredAt || kept.retiredAt.messageId < messageId) return kept;
      const { supersededBy: _by, retiredAt: _at, ...rest } = kept;
      return rest;
    });
}

// Each character keeps its newest entries, so one talkative subject cannot fill the private block
// (or the whole store) with scene detail; pinned entries never count against either cap, and a row that
// keeps a secret is never evicted: it takes its slot first, so the newest other rows fill what is left.
const knowledgeKey = (content: string) => content.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const SECRET_TAGS: ReadonlySet<EpistemicTag> = new Set<EpistemicTag>(["unaware", "hiding"]);

export const restrictsSecret = (entry: EpistemicEntry): boolean => SECRET_TAGS.has(entry.tag) && !entry.supersededBy;

export const protectsSecret = (entry: EpistemicEntry): boolean => restrictsSecret(entry) && isLive(entry);

const contests = (claim: Set<string>, other: Set<string>): boolean => restatesWords(other, claim) || restatesWords(claim, other);

// Models ignore "asymmetry only" and hand every character present the same [knows] line about the
// scene. Such a fact is the scene itself, not private knowledge: dropped when three or more
// characters, or every character present, get it in one batch, unless another line in the batch
// (or an [unaware]/[hiding] row already stored) says the same thing as someone's secret.

export function dropCommonKnowledge(signals: ParsedEpistemicSignal[], present: string[], stored: EpistemicEntry[] = []): ParsedEpistemicSignal[] {
  const everyone = new Set(present.map(normalize));
  const knowers = new Map<string, Set<string>>();
  const contested = new Set<string>();
  const contesting = activeEpistemic(stored).filter((entry) => SECRET_TAGS.has(entry.tag)).map((entry) => contentWords(entry.content));
  for (const signal of signals) {
    const key = knowledgeKey(signal.content);
    if (signal.tag !== "knows") { contested.add(key); contesting.push(contentWords(signal.content)); continue; }
    const subjects = knowers.get(key) ?? new Set<string>();
    subjects.add(normalize(signal.subject));
    knowers.set(key, subjects);
  }
  const isContested = (key: string) => contested.has(key) || contesting.some((words) => contests(contentWords(key), words));
  const common = new Set([...knowers].filter(([key, subjects]) =>
    !isContested(key) && (subjects.size >= 3 || (everyone.size >= 2 && [...everyone].every((name) => subjects.has(name))))).map(([key]) => key));
  return signals.filter((signal) => signal.tag !== "knows" || !common.has(knowledgeKey(signal.content)));
}

const isRetired = (entry: EpistemicEntry): boolean => Boolean(entry.supersededBy || entry.foldedInto);

function secretEchoes(pass: EpistemicEntry[]): EpistemicEntry[] {
  const secrets = pass.filter(restrictsSecret);
  if (!secrets.length) return [];
  const named = new Set(pass.flatMap((entry) => [...contentWords(entry.subject)]));
  const words = (entry: EpistemicEntry) => new Set([...contentWords(entry.content)].filter((word) => !named.has(word)));
  const phrasings = secrets.map(words).filter((phrasing) => phrasing.size >= RESTATE_MIN_SHARED_WORDS);
  return pass.filter((entry) => entry.tag !== "unaware" && !restrictsSecret(entry) && phrasings.some((phrasing) => restatesWords(phrasing, words(entry))));
}

export function capEpistemic(entries: EpistemicEntry[], cap: number = EPISTEMIC_CAP, subjectCap: number = EPISTEMIC_SUBJECT_CAP): EpistemicEntry[] {
  const keep = new Set<string>();
  for (const retiredPass of [false, true]) {
    const pass = entries.filter((entry) => !entry.pinned && isRetired(entry) === retiredPass);
    const perSubject = new Map<string, number>();
    const reserved = [...pass.filter(restrictsSecret), ...secretEchoes(pass)];
    for (const entry of reserved) {
      keep.add(entry.id);
      perSubject.set(normalize(entry.subject), (perSubject.get(normalize(entry.subject)) ?? 0) + 1);
    }
    let total = reserved.length;
    for (const entry of [...pass].reverse()) {
      if (keep.has(entry.id)) continue;
      const subject = normalize(entry.subject);
      const count = perSubject.get(subject) ?? 0;
      if (count >= subjectCap || total >= cap) continue;
      perSubject.set(subject, count + 1);
      total += 1;
      keep.add(entry.id);
    }
  }
  return entries.filter((entry) => entry.pinned || keep.has(entry.id));
}

export function capKnowledge(
  before: EpistemicEntry[],
  entries: EpistemicEntry[],
  note?: (summary: string, text: string) => void,
  ceiling: number = EPISTEMIC_SECRET_CEILING,
): EpistemicEntry[] {
  const capped = capEpistemic(entries);
  const count = capped.filter(restrictsSecret).length;
  if (count > ceiling && before.filter(restrictsSecret).length <= ceiling) {
    note?.("Secrets past the knowledge cap", `${count} secret rows are kept past the cap of ${ceiling}; none is dropped, so the store grows with them.`);
  }
  return capped;
}

export function isEpistemicTag(value: string): value is EpistemicTag {
  return (EPISTEMIC_TAGS as readonly string[]).includes(value);
}
