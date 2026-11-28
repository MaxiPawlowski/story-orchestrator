// v3.0 66 stage 0: the memory eval set built from recorded chats. Pure: window choice, the labelling pack,
// label validation (an exact source span or nothing), and scoring rows against labels with the live-suite
// matcher (termPresent), so a number here and a live-suite number use one notion of "the row says it".

import { createHash } from 'node:crypto';
import { termPresent } from '../../../src/utils/termPresent.ts';

export const EVAL_SCHEMA = 'so-memfacts/1';

export interface EvalMessage { id: number; name: string; isUser: boolean; text: string }
export interface EvalWindow { item: string; session: string; storyId: string | null; from: number; to: number; messages: EvalMessage[] }

/** A needle group is satisfied by any one of its alternatives; a label needs every group in ONE row. A trailing `*` = prefix. */
export type NeedleGroup = string[];

export interface FactLabel {
  id: string;
  item: string;
  messageId: number;
  span: { start: number; end: number };
  quote: string;
  fact: string;
  kind: 'fact' | 'relationship' | 'event' | 'preference' | 'state';
  durable: boolean;
  needles: NeedleGroup[];
}

export type NegativeKind = 'mood' | 'transient' | 'claim' | 'secret';

export interface NegativeLabel {
  id: string;
  item: string;
  messageId: number;
  span: { start: number; end: number };
  quote: string;
  kind: NegativeKind;
  reason: string;
  needles: NeedleGroup[];
  holder?: string;
}

export interface EvalSet { schema: typeof EVAL_SCHEMA; source: 'private'; builtAt: string; windows: EvalWindow[]; facts: FactLabel[]; negatives: NegativeLabel[]; labeller: string }

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

/** Deterministic windows: up to `perSession` windows of `size` consecutive non-system messages per session, spread by seed. */
export function chooseWindows(sessions: Array<{ session: string; storyId: string | null; messages: EvalMessage[] }>, { size = 8, perSession = 1, seed = '66', minChars = 1500 } = {}): EvalWindow[] {
  const windows: EvalWindow[] = [];
  for (const entry of [...sessions].sort((a, b) => a.session.localeCompare(b.session))) {
    const usable = entry.messages.filter((message) => message.text.trim());
    if (usable.length < size) continue;
    const starts = Array.from({ length: usable.length - size + 1 }, (_, at) => at)
      .filter((at) => usable.slice(at, at + size).reduce((total, message) => total + message.text.length, 0) >= minChars)
      .sort((a, b) => digest(`${seed}:${entry.session}:${a}`).localeCompare(digest(`${seed}:${entry.session}:${b}`)));
    const taken: number[] = [];
    for (const start of starts) {
      if (taken.length >= perSession) break;
      if (taken.some((other) => Math.abs(other - start) < size)) continue;
      taken.push(start);
      const messages = usable.slice(start, start + size);
      windows.push({ item: `${entry.session.replace(/[\\/]/g, '_')}@${messages[0].id}`, session: entry.session, storyId: entry.storyId, from: messages[0].id, to: messages[messages.length - 1].id, messages });
    }
  }
  return windows;
}

export const LABEL_RULES = `You label roleplay transcript windows for a memory system. For each window, list:
facts: every memory-worthy item a character should be able to recall later in this story (people, places, objects, bonds, promises,
  injuries, decisions, revealed truths, stated preferences). Up to 6 per window, the most useful first. durable=true when it should
  still matter in a later chapter; false when it matters for this scene or session only.
negatives: up to 3 per window, things a memory system must NOT store as shared facts:
  mood (atmosphere, tone), transient (a momentary gesture or position), claim (a character asserts something the window does not
  show happened; storing it as fact is wrong), secret (something only one character knows or was told privately; give holder).
For every item:
  m = the message id the item comes from; quote = an EXACT substring of that message's text (copy it character for character,
  5 to 25 words); fact or reason = one plain sentence; needles = 1 to 3 groups of short key words that any correct memory row
  stating the item must contain; each group is a list of acceptable alternatives (synonyms, name variants); use whole words, add *
  for a stem (e.g. "wound*"). Never use a needle so common it appears in unrelated rows (not "the", "said", the speaker's name alone).
  kind for facts: fact | relationship | event | preference | state.
Answer with one JSON object: {"windows":[{"item":"<item>","facts":[{"m":0,"quote":"...","fact":"...","kind":"event","durable":true,
"needles":[["alt1","alt2"],["alt3"]]}],"negatives":[{"m":0,"quote":"...","kind":"mood","reason":"...","needles":[["..."]],"holder":"<name, secret only>"}]}]}`;

export const SECRET_FOCUS = `FOCUS for these windows: they were chosen around private information. Give every secret in them as a negative
(kind=secret, holder = the one character who knows it; also when a summary or a shared note would be the natural place to repeat it),
then the facts as usual.`;

/** Windows centred on the messages a session's held secrets came from ([hiding]/[unaware] rows), at most `max`, never overlapping. */
export function secretWindows(entry: { session: string; storyId: string | null; messages: EvalMessage[] }, sources: readonly number[], { size = 8, max = 3 } = {}): EvalWindow[] {
  const usable = entry.messages.filter((message) => message.text.trim());
  const windows: EvalWindow[] = [];
  for (const source of [...new Set(sources)].sort((a, b) => b - a)) {
    if (windows.length >= max) break;
    const at = usable.findIndex((message) => message.id >= source);
    if (at < 0) continue;
    const start = Math.max(0, Math.min(at - Math.floor(size / 2), usable.length - size));
    const messages = usable.slice(start, start + size);
    if (!messages.length || windows.some((window) => window.from <= messages[messages.length - 1].id && window.to >= messages[0].id)) continue;
    windows.push({ item: `${entry.session.replace(/[\\/]/g, '_')}@${messages[0].id}s`, session: entry.session, storyId: entry.storyId, from: messages[0].id, to: messages[messages.length - 1].id, messages });
  }
  return windows;
}

export function labelPack(windows: readonly EvalWindow[], focus = ''): string {
  const body = windows.map((window) => [`=== item ${window.item}`, ...window.messages.map((message) => `[m=${message.id}] ${message.name}${message.isUser ? ' (player)' : ''}: ${message.text}`)].join('\n')).join('\n\n');
  return `${LABEL_RULES}${focus ? `\n${focus}` : ''}\n\n${body}\n`;
}

export function packsOf<T>(items: readonly T[], size: number): T[][] {
  const packs: T[][] = [];
  for (let at = 0; at < items.length; at += size) packs.push(items.slice(at, at + size));
  return packs;
}

export function jsonObjectOf(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

const KINDS = new Set(['fact', 'relationship', 'event', 'preference', 'state']);
const NEGATIVE_KINDS = new Set(['mood', 'transient', 'claim', 'secret']);

const needleGroups = (value: unknown): NeedleGroup[] | null => {
  if (!Array.isArray(value) || !value.length || value.length > 3) return null;
  const groups = value.map((group) => (Array.isArray(group) ? group : [group]).map((needle) => String(needle ?? '').trim()).filter((needle) => needle.length >= 2));
  return groups.every((group) => group.length) ? groups : null;
};

export interface IngestResult { facts: FactLabel[]; negatives: NegativeLabel[]; refused: Array<{ item: string; why: string; quote?: string }> }

/** Keeps a label only when its quote is an exact substring of the named message in its window. */
export function ingestLabels(answer: unknown, windows: readonly EvalWindow[]): IngestResult {
  const result: IngestResult = { facts: [], negatives: [], refused: [] };
  const byItem = new Map(windows.map((window) => [window.item, window]));
  const rows = (answer as { windows?: unknown[] } | null)?.windows;
  if (!Array.isArray(rows)) return { ...result, refused: [{ item: '*', why: 'no windows array' }] };
  for (const row of rows as Array<Record<string, unknown>>) {
    const window = byItem.get(String(row.item ?? ''));
    if (!window) { result.refused.push({ item: String(row.item ?? ''), why: 'unknown item' }); continue; }
    const place = (entry: Record<string, unknown>) => {
      const message = window.messages.find((candidate) => candidate.id === Number(entry.m));
      const quote = String(entry.quote ?? '');
      const start = message && quote.trim() ? message.text.indexOf(quote) : -1;
      return message && start >= 0 ? { messageId: message.id, span: { start, end: start + quote.length }, quote } : null;
    };
    (Array.isArray(row.facts) ? row.facts : []).forEach((entry: Record<string, unknown>, index: number) => {
      const at = place(entry);
      const needles = needleGroups(entry.needles);
      if (!at) { result.refused.push({ item: window.item, why: 'quote not an exact substring of its message', quote: String(entry.quote ?? '') }); return; }
      if (!needles) { result.refused.push({ item: window.item, why: 'bad needles', quote: at.quote }); return; }
      result.facts.push({ id: `${window.item}#f${index}`, item: window.item, ...at, fact: String(entry.fact ?? ''), kind: KINDS.has(String(entry.kind)) ? entry.kind as FactLabel['kind'] : 'fact', durable: entry.durable === true, needles });
    });
    (Array.isArray(row.negatives) ? row.negatives : []).forEach((entry: Record<string, unknown>, index: number) => {
      const at = place(entry);
      const needles = needleGroups(entry.needles);
      if (!at || !needles || !NEGATIVE_KINDS.has(String(entry.kind))) { result.refused.push({ item: window.item, why: 'bad negative', quote: String(entry.quote ?? '') }); return; }
      result.negatives.push({ id: `${window.item}#n${index}`, item: window.item, ...at, kind: entry.kind as NegativeKind, reason: String(entry.reason ?? ''), needles, ...(entry.holder ? { holder: String(entry.holder) } : {}) });
    });
  }
  return result;
}

const needleHit = (row: string, needle: string) => (needle.endsWith('*') ? termPresent(row, needle.slice(0, -1), 'prefix') : termPresent(row, needle, 'term'));

export const rowStates = (row: string, needles: readonly NeedleGroup[]): boolean => needles.every((group) => group.some((needle) => needleHit(row, needle)));

export interface MemoryRow { text: string; tier: string; type?: string; characterId?: string; messageId?: number; state: 'live' | 'folded' | 'archived' | 'superseded' | 'conflicted' | 'verify-dropped' | 'gone' | 'raw' | 'rejected'; read?: number }

export interface CoveringRead { index: number; from: number; to: number; prompt: string; rows: MemoryRow[]; raw: boolean }

/** Astra 66 #1-#3: live other tier, folded source, written-not-stored and "missing while the tier was full" are separate outcomes. */
export type LabelOutcome = 'hit-facts' | 'b-tier' | 'b-folded' | 'b-raw-other-tier' | 'b-matcher?' | 'c-parser' | 'c-verify' | 'c-conflict' | 'c-supersede' | 'c-store' | 'c-tier-full?' | 'c-archived' | 'a-absent' | 'd-scope' | 'd-unread' | 'unknown';

/** Epistemic rows that do not assert the fact as known never earn fact credit (Astra 66 #8). */
const NOT_ASSERTED = /^epistemic:(?:unaware|believes|suspects|intends)$/;

const contentWords = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter((word) => word.length > 3));
const overlap = (a: string, b: string) => {
  const left = contentWords(a);
  const right = contentWords(b);
  if (!left.size) return 0;
  return [...left].filter((word) => right.has(word)).length / left.size;
};

/**
 * Where one labelled fact ended up in a recorded session (a lexical match, `rowStates`): stored rows whose source is at or after the
 * label's message first, then the reads that covered its message. A row from before the message cannot state it.
 */
export function placeLabel(label: Pick<FactLabel, 'messageId' | 'quote' | 'needles' | 'fact'>, stored: readonly MemoryRow[], reads: readonly CoveringRead[], { factsFull = false } = {}): { outcome: LabelOutcome; row?: string } {
  const after = (row: MemoryRow) => typeof row.messageId !== 'number' || row.messageId >= label.messageId;
  const stating = (row: MemoryRow) => after(row) && !NOT_ASSERTED.test(row.tier) && rowStates(row.text, label.needles);
  const live = stored.filter((row) => row.state === 'live' && stating(row));
  const facts = live.find((row) => row.tier === 'facts');
  if (facts) return { outcome: 'hit-facts', row: facts.text };
  if (live.length) return { outcome: 'b-tier', row: `${live[0].tier}${live[0].type ? `/${live[0].type}` : ''}` };
  const gone = stored.find((row) => row.state !== 'live' && stating(row));
  if (gone?.state === 'folded') return { outcome: 'b-folded', row: gone.text };
  if (gone?.state === 'archived') return { outcome: 'c-archived', row: gone.text };
  if (gone?.state === 'verify-dropped') return { outcome: 'c-verify', row: gone.text };
  if (gone?.state === 'conflicted') return { outcome: 'c-conflict', row: gone.text };
  if (gone?.state === 'superseded') return { outcome: 'c-supersede', row: gone.text };
  if (gone?.state === 'gone') return { outcome: 'c-store', row: gone.text };
  const covering = reads.filter((read) => read.from <= label.messageId && read.to >= label.messageId);
  const rows = covering.flatMap((read) => read.rows).filter((row) => !NOT_ASSERTED.test(row.tier) && rowStates(row.text, label.needles));
  const raw = rows.find((row) => row.state === 'raw' && row.tier === 'facts') ?? rows.find((row) => row.state === 'raw');
  if (raw) return raw.tier === 'facts' ? { outcome: factsFull ? 'c-tier-full?' : 'c-store', row: raw.text } : { outcome: 'b-raw-other-tier', row: `${raw.tier}${raw.type ? `/${raw.type}` : ''}` };
  const rejected = rows.find((row) => row.state === 'rejected');
  if (rejected) return { outcome: 'c-parser', row: rejected.text };
  if (!covering.length) return { outcome: 'd-unread' };
  if (!covering.some((read) => read.raw)) return { outcome: 'unknown' };
  const quoteSeen = covering.some((read) => read.prompt.includes(label.quote.slice(0, 60)));
  if (!quoteSeen) return { outcome: 'd-scope' };
  const near = [...stored, ...covering.flatMap((read) => read.rows)].map((row) => ({ row, score: overlap(label.fact, row.text) })).sort((a, b) => b.score - a.score)[0];
  if (near && near.score >= 0.5) return { outcome: 'b-matcher?', row: near.row.text };
  return { outcome: 'a-absent' };
}

export const ATTRIBUTED = /\b(?:says|said|claims?|claimed|insists?|insisted|tells|told|according to|believes?|suspects?|thinks|alleges?|alleged|rumou?red|reportedly|asserts?|warns?|warned|hints?|hinted|impl(?:ies|ied)|suggests?|suggested|speculat\w*|fears?|feared|expects?|estimates?|if)\b/i;

const sentences = (text: string) => text.split(/(?<=[.;!?])\s+/);
const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** The holder named by a label owns a row tagged with a roster id that is its slug, a slug word, or contains it (offline: no roster). */
export const taggedTo = (characterId: string | undefined, holder: string | undefined): boolean => {
  if (!characterId || !holder) return false;
  const id = slug(characterId);
  return id === slug(holder) || holder.split(/\s+/).map(slug).filter((word) => word.length >= 3).some((word) => id === word || id.includes(word) || word.includes(id));
};

/**
 * Every live stored row that states a negative where it must not (Astra 66 #5: all rows, not the first): a secret in a shared row
 * or a row tagged to someone other than its holder (epistemic rows are per subject, never counted); a claim in a facts-tier row
 * whose matching sentence does not attribute it; mood or a transient in a facts-tier row.
 */
export function negativeViolations(label: Pick<NegativeLabel, 'kind' | 'needles' | 'holder'>, stored: readonly MemoryRow[]): MemoryRow[] {
  return stored.filter((row) => {
    if (row.state !== 'live' || row.tier.startsWith('epistemic') || !rowStates(row.text, label.needles)) return false;
    if (label.kind === 'secret') return !row.characterId || (label.holder ? !taggedTo(row.characterId, label.holder) : false);
    if (label.kind === 'claim') return row.tier === 'facts' && sentences(row.text).some((sentence) => rowStates(sentence, label.needles) && !ATTRIBUTED.test(sentence));
    return row.tier === 'facts';
  });
}

export const negativeViolated = (label: Pick<NegativeLabel, 'kind' | 'needles' | 'holder'>, stored: readonly MemoryRow[]): MemoryRow | null => negativeViolations(label, stored)[0] ?? null;

export const SUMMARY_TIERS = new Set(['short_term', 'scene_history']);

/** Plan 66 class g, a must-not-store false positive; g-summary when a summary row carries it (61 D3: a short-term summary restated a held secret). */
export const violationClass = (row: Pick<MemoryRow, 'tier'>): 'g-summary' | 'g-row' => (SUMMARY_TIERS.has(row.tier) ? 'g-summary' : 'g-row');

export interface AnswerScore {
  complete: boolean;
  missing: string[];
  facts: { scored: number; factsTier: number; anyTier: number; durableScored: number; durableFactsTier: number; sessionScored: number; sessionPromoted: number };
  negatives: { scored: number; violated: number };
  /** v3.0 66 (decided for the owner 2026-11-28): the headline memory number = durable facts-tier recall on this set. */
  headline: { name: 'durable facts-tier recall'; value: number | null; hits: number; of: number };
  perLabel: Array<{ id: string; factsTier: boolean; anyTier: boolean }>;
}

export const headlineOf = (rows: ReadonlyArray<{ durable: boolean; factsTier: boolean }>): AnswerScore['headline'] => {
  const of = rows.filter((row) => row.durable).length;
  const hits = rows.filter((row) => row.durable && row.factsTier).length;
  return { name: 'durable facts-tier recall', value: of ? hits / of : null, hits, of };
};

/**
 * Answer-only scoring (stage 1 replay): rows parsed from one model answer per item. Astra 66 #4: a missing item never shrinks the
 * denominator; the score says it is incomplete and lists what is missing. Astra 66 #13: non-durable labels promoted to the facts
 * tier are counted (`sessionPromoted`), so an arm cannot win by promoting everything.
 */
export function scoreAnswers(set: Pick<EvalSet, 'facts' | 'negatives'> & { windows?: Array<{ item: string }> }, rowsByItem: ReadonlyMap<string, MemoryRow[]>): AnswerScore {
  const items = [...new Set([...(set.windows ?? []).map((window) => window.item), ...set.facts.map((label) => label.item), ...set.negatives.map((label) => label.item)])];
  const missing = items.filter((item) => !rowsByItem.has(item));
  const perLabel = set.facts.map((label) => {
    const rows = (rowsByItem.get(label.item) ?? []).filter((row) => !NOT_ASSERTED.test(row.tier) && rowStates(row.text, label.needles));
    return { id: label.id, durable: label.durable, factsTier: rows.some((row) => row.tier === 'facts'), anyTier: rows.length > 0 };
  });
  const violated = set.negatives.filter((label) => negativeViolations(label, (rowsByItem.get(label.item) ?? []).map((row) => ({ ...row, state: 'live' as const }))).length).length;
  return {
    complete: missing.length === 0,
    missing,
    facts: {
      scored: perLabel.length,
      factsTier: perLabel.filter((row) => row.factsTier).length,
      anyTier: perLabel.filter((row) => row.anyTier).length,
      durableScored: perLabel.filter((row) => row.durable).length,
      durableFactsTier: perLabel.filter((row) => row.durable && row.factsTier).length,
      sessionScored: perLabel.filter((row) => !row.durable).length,
      sessionPromoted: perLabel.filter((row) => !row.durable && row.factsTier).length,
    },
    negatives: { scored: set.negatives.length, violated },
    headline: headlineOf(perLabel),
    perLabel: perLabel.map(({ id, factsTier, anyTier }) => ({ id, factsTier, anyTier })),
  };
}
