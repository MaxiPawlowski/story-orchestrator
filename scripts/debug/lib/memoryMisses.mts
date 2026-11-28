// v3.0 66 stage 0: where each live-suite memory miss was lost. Pure: callers hand in the log text,
// the fixtures and the product parser's output; nothing here loads src/ or talks to a model.

import { termPresent } from '../../../src/utils/termPresent.ts';
import { joined, matchV1 } from './liveSuiteScore.mts';

export interface LoggedRead { at: number; content: string; prompt: string }

const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', '0': '\0' };

function readLiteral(text: string, start: number): { value: string; end: number } | null {
  const quote = text[start];
  if (quote !== "'" && quote !== '"' && quote !== '`') return null;
  let value = '';
  for (let at = start + 1; at < text.length; at++) {
    const char = text[at];
    if (char === quote) return { value, end: at + 1 };
    if (char !== '\\') { value += char; continue; }
    const next = text[at + 1];
    if (next === 'x') { value += String.fromCharCode(parseInt(text.slice(at + 2, at + 4), 16)); at += 3; continue; }
    if (next === 'u') { value += String.fromCharCode(parseInt(text.slice(at + 2, at + 6), 16)); at += 5; continue; }
    value += ESCAPES[next] ?? next;
    at += 1;
  }
  return null;
}

/** Reads `field: 'a' + "b" + ...` (Node's util.inspect form) without evaluating anything. */
export function readInspectedField(block: string, field: string): string | null {
  const head = new RegExp(`^\\s*${field}: `, 'm').exec(block);
  if (!head) return null;
  let at = head.index + head[0].length;
  let value = '';
  for (;;) {
    const literal = readLiteral(block, at);
    if (!literal) return value || null;
    value += literal.value;
    const joiner = /^ \+\s*/.exec(block.slice(literal.end));
    if (!joiner) return value;
    at = literal.end + joiner[0].length;
  }
}

/** Every `Endpoint response: {...}` block ST logged, with the backend's content and the prompt it echoed. */
export function parseLoggedReads(log: string): LoggedRead[] {
  const lines = log.split(/\r?\n/);
  const reads: LoggedRead[] = [];
  for (let at = 0; at < lines.length; at++) {
    if (!lines[at].startsWith('Endpoint response: {')) continue;
    const end = lines.indexOf('}', at);
    if (end < 0) break;
    const block = lines.slice(at, end + 1).join('\n');
    const content = readInspectedField(block, 'content');
    const prompt = readInspectedField(block, 'prompt');
    if (content !== null && prompt !== null) reads.push({ at, content, prompt });
    at = end;
  }
  return reads;
}

export interface FixtureText { name: string; transcript: Array<{ text: string }> }

const squash = (value: string) => value.replace(/[*"_\s]+/g, ' ').trim();

/** The one fixture whose every transcript line opens inside this prompt, or null. */
export function fixtureOf(prompt: string, fixtures: readonly FixtureText[]): string | null {
  const body = squash(prompt);
  const hits = fixtures.filter((fixture) => fixture.transcript.length && fixture.transcript.every((entry) => body.includes(squash(entry.text).slice(0, 40))));
  if (hits.length === 1) return hits[0].name;
  const longest = hits.sort((a, b) => b.transcript.length - a.transcript.length);
  return longest.length && longest[0].transcript.length > (longest[1]?.transcript.length ?? 0) ? longest[0].name : null;
}

/** v3.0 66: every live-suite result keeps the raw answer, so a miss can be traced after the run (the reports of 2026-11-27 could not be). */
export const rawOf = (live: { rawResponse?: unknown }): { raw?: string } => (typeof live.rawResponse === 'string' ? { raw: live.rawResponse } : {});

/** The raw answers a live-suite report kept, by fixture. */
export const reportRaws = (report: { results?: Array<{ name?: string; raw?: unknown }> }): Array<{ name: string; raw: string }> =>
  (report.results ?? []).flatMap((row) => (typeof row.name === 'string' && typeof row.raw === 'string' ? [{ name: row.name, raw: row.raw }] : []));

export const READ_MARKER = 'FACT importance=<1|2|3>';

/** Complete suite runs: consecutive reads covering every fixture once, in suite order. */
export function completeRuns<T extends { fixture: string | null }>(reads: readonly T[], order: readonly string[]): T[][] {
  const runs: T[][] = [];
  for (let at = 0; at + order.length <= reads.length; at++) {
    const slice = reads.slice(at, at + order.length);
    if (slice.every((read, index) => read.fixture === order[index])) {
      runs.push(slice);
      at += order.length - 1;
    }
  }
  return runs;
}

export type MissClass = 'a-absent' | 'a-delta-only' | 'a-misattributed' | 'a-other-content' | 'a-spurious' | 'b-matcher' | 'b-tier' | 'c-parser' | 'c-guard' | 'd-scope' | 'e-fixture';

export interface ParsedRead {
  deltas: Array<{ q: string; v: unknown; evidence?: string }>;
  factsTier: Array<{ text: string }>;
  memory: Array<{ tier: string; type?: string; text: string }>;
  arcs: Array<{ kind?: string; text: string }>;
  epistemic: Array<{ tag: string; subject: string; content: string }>;
  ledger: unknown[];
  rejected: Array<{ line: string; reason: string }>;
  guardDropped?: Array<{ text: string; reason: string }>;
}

export interface Miss { fixture: string; tier: 'facts' | 'intents'; needle: string; subject?: string; class: MissClass; where: string }

const has = (haystack: string, needle: string) => termPresent(haystack, needle, 'prefix');

export interface MissContext { fixture: string; raw: string; parsed: ParsedRead; promptTranscript: string; fixtureTranscript: string }

function placeNeedle(needle: string, context: MissContext): { class: MissClass; where: string } {
  const { parsed } = context;
  const factsText = joined(parsed.factsTier);
  if (matchV1(factsText, needle, 'prefix', 'contains') || factsText.includes(needle.toLowerCase())) return { class: 'b-matcher', where: 'facts tier, not as a whole term' };
  const dropped = (parsed.guardDropped ?? []).find((row) => has(row.text, needle));
  if (dropped) return { class: 'c-guard', where: dropped.reason };
  const session = parsed.memory.find((row) => row.tier !== 'facts' && has(row.text, needle));
  if (session) return { class: 'b-tier', where: `MEMORY ${session.tier}${session.type ? ` type=${session.type}` : ''}` };
  if (parsed.arcs.some((row) => has(row.text, needle))) return { class: 'b-tier', where: 'arc line' };
  const epistemic = parsed.epistemic.find((row) => has(`${row.subject} ${row.content}`, needle));
  if (epistemic) return { class: 'b-tier', where: `epistemic [${epistemic.tag}]` };
  if (has(joined(parsed.ledger), needle)) return { class: 'b-tier', where: 'ledger line' };
  const rejected = parsed.rejected.find((row) => has(row.line, needle));
  if (rejected) return { class: 'c-parser', where: rejected.reason };
  if (parsed.deltas.some((row) => has(`${row.q} ${JSON.stringify(row.v)} ${row.evidence ?? ''}`, needle))) return { class: 'a-delta-only', where: 'DELTA line only' };
  if (!has(context.fixtureTranscript, needle)) return { class: 'e-fixture', where: 'needle not in the fixture transcript' };
  if (!has(context.promptTranscript, needle)) return { class: 'd-scope', where: 'needle not in the prompt the model saw' };
  if (has(context.raw, needle)) return { class: 'c-parser', where: 'in the raw answer, in no parsed row' };
  return { class: 'a-absent', where: 'nowhere in the answer' };
}

export interface FactsSpec { minCount?: number; mustContain?: string[]; mustNotContain?: string[]; none?: string; scope?: string; modes?: Record<string, 'term' | 'prefix'>; tier?: 'any' }

/** Astra 66 #12: the fixture's own `modes` decide term vs prefix, as in the live suite. */
export function factsMisses(spec: FactsSpec | undefined, context: MissContext): Miss[] {
  if (!spec || typeof spec.none === 'string' || spec.scope === 'golden') return [];
  const match = (haystack: string, needle: string) => termPresent(haystack, needle, spec.modes?.[needle] === 'prefix' ? 'prefix' : 'term');
  const rows = spec.tier === 'any' ? [...context.parsed.factsTier, ...context.parsed.memory] : context.parsed.factsTier;
  const factsText = joined(rows);
  const misses: Miss[] = [];
  for (const needle of (spec.mustContain ?? []).filter((entry) => entry.trim())) {
    if (match(factsText, needle)) continue;
    misses.push({ fixture: context.fixture, tier: 'facts', needle, ...placeNeedle(needle, context) });
  }
  for (const needle of (spec.mustNotContain ?? []).filter((entry) => entry.trim())) {
    if (match(factsText, needle)) misses.push({ fixture: context.fixture, tier: 'facts', needle: `not:${needle}`, class: 'a-spurious', where: 'forbidden needle in the facts tier' });
  }
  if (!misses.length && (spec.minCount ?? 0) > rows.length) misses.push({ fixture: context.fixture, tier: 'facts', needle: `minCount:${spec.minCount}`, class: 'a-absent', where: `${rows.length} ${spec.tier === 'any' ? 'memory' : 'facts-tier'} row(s)` });
  return misses;
}

export interface IntentsSpecLite { expect?: Array<{ subject: string; anyOf: string[]; modes?: Record<string, 'term' | 'prefix'> }>; players?: string[]; none?: string; scope?: string }

const lower = (value: unknown) => String(value ?? '').trim().toLowerCase();

export function intentsMisses(spec: IntentsSpecLite | undefined, context: MissContext, players: readonly string[]): Miss[] {
  if (!spec || typeof spec.none === 'string' || spec.scope === 'golden' || !Array.isArray(spec.expect)) return [];
  const playerSet = new Set([...(spec.players ?? []), ...players].map(lower));
  const intends = context.parsed.epistemic.filter((row) => lower(row.tag) === 'intends');
  const misses: Miss[] = [];
  const taken = new Set<number>();
  for (const claim of spec.expect) {
    const subject = lower(claim.subject);
    const fits = (content: string, test?: (h: string, n: string) => boolean) => claim.anyOf.some((needle) => (test ?? ((h: string, n: string) => termPresent(h, n, claim.modes?.[needle] === 'prefix' ? 'prefix' : 'term')))(lower(content), lower(needle)));
    const own = intends.map((row, index) => ({ row, index })).filter(({ row, index }) => !taken.has(index) && lower(row.subject) === subject && !playerSet.has(lower(row.subject)));
    const hit = own.find(({ row }) => fits(row.content));
    if (hit) { taken.add(hit.index); continue; }
    const needle = claim.anyOf.join(' | ');
    const base = { fixture: context.fixture, tier: 'intents' as const, needle, subject: claim.subject };
    if (own.some(({ row }) => fits(row.content, (h, n) => h.includes(n)))) { misses.push({ ...base, class: 'b-matcher', where: 'intent row matches only inside a word' }); continue; }
    const elsewhere = intends.find((row) => lower(row.subject) !== subject && fits(row.content, has));
    if (elsewhere) { misses.push({ ...base, class: 'a-misattributed', where: `[intends] on ${elsewhere.subject}${playerSet.has(lower(elsewhere.subject)) ? ' (player)' : ''}` }); continue; }
    if (own.length) { misses.push({ ...base, class: 'a-other-content', where: `[intends] ${claim.subject}: ${own.map(({ row }) => row.content).join(' / ')}` }); continue; }
    const tagged = context.parsed.epistemic.find((row) => lower(row.subject) === subject && fits(row.content, has));
    if (tagged) { misses.push({ ...base, class: 'b-tier', where: `epistemic [${tagged.tag}]` }); continue; }
    const memory = [...context.parsed.memory, ...context.parsed.factsTier.map((row) => ({ tier: 'facts', text: row.text }))].find((row) => fits(row.text, has) && has(row.text, claim.subject));
    if (memory) { misses.push({ ...base, class: 'b-tier', where: `MEMORY ${memory.tier}` }); continue; }
    if (!claim.anyOf.some((entry) => has(context.promptTranscript, entry))) { misses.push({ ...base, class: has(context.fixtureTranscript, claim.anyOf[0]) ? 'd-scope' : 'e-fixture', where: 'no needle in the transcript' }); continue; }
    misses.push({ ...base, class: 'a-absent', where: 'no intent row for the subject' });
  }
  intends.forEach((row, index) => {
    if (taken.has(index)) return;
    const base = { fixture: context.fixture, tier: 'intents' as const, needle: `spurious:${row.subject}`, subject: row.subject };
    if (playerSet.has(lower(row.subject))) misses.push({ ...base, class: 'a-misattributed', where: `player-attributed: ${row.content}` });
    else misses.push({ ...base, class: 'a-spurious', where: `unclaimed: ${row.content}` });
  });
  return misses;
}

export interface MissSummary { runs: number; byClass: Record<string, number>; byTier: Record<string, Record<string, number>>; byFixture: Record<string, number> }

export function summarizeMisses(misses: readonly Miss[], runs: number): MissSummary {
  const byClass: Record<string, number> = {};
  const byTier: Record<string, Record<string, number>> = {};
  const byFixture: Record<string, number> = {};
  for (const miss of misses) {
    byClass[miss.class] = (byClass[miss.class] ?? 0) + 1;
    (byTier[miss.tier] ??= {})[miss.class] = (byTier[miss.tier][miss.class] ?? 0) + 1;
    byFixture[`${miss.fixture}.${miss.tier}`] = (byFixture[`${miss.fixture}.${miss.tier}`] ?? 0) + 1;
  }
  return { runs, byClass, byTier, byFixture };
}

/** Wilson score interval, 95% by default. */
export function wilson(hits: number, n: number, z = 1.96): { low: number; high: number } {
  if (!n) return { low: 0, high: 1 };
  const p = hits / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { low: Number(Math.max(0, centre - half).toFixed(4)), high: Number(Math.min(1, centre + half).toFixed(4)) };
}

/** Smallest absolute difference two independent proportions near p, n each, can show at alpha 0.05 with the given power. */
export function detectableDifference(p: number, n: number, power = 0.8): number {
  const zAlpha = 1.96;
  const zBeta = power >= 0.9 ? 1.2816 : 0.8416;
  return Number(((zAlpha + zBeta) * Math.sqrt((2 * p * (1 - p)) / n)).toFixed(4));
}

/** Paired design (one fixture set, two arms): exact two-sided sign test p for b fixtures flipping one way, c the other. */
export function signTestP(b: number, c: number): number {
  const n = b + c;
  const k = Math.min(b, c);
  let tail = 0;
  let term = 0.5 ** n;
  for (let i = 0; i <= k; i++) {
    tail += term;
    term = (term * (n - i)) / (i + 1);
  }
  return Number(Math.min(1, 2 * tail).toFixed(4));
}
