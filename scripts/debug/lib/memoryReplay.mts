// v3.0 66 stage 1: offline replay driver, the pure half. Rebuilds a recorded session's read state at any point (engine
// history, stored memory with later writes undone), checks prompt parity section by section against the recorded audit
// prompts and wire payloads, and runs plug-in arms against a model endpoint given as a parameter. No fs, no model here:
// the product read path is injected (memoryReplayProduct.mts) and the transport is a fetch-like function.

import { createHash } from 'node:crypto';
import { journalRows } from './journalLoad.mts';
import { rowStates, type NegativeLabel } from './memoryEval.mts';
import { citationNumbers, citedRowLines, withoutCitations } from '../../../src/memory/citations.ts';

export const REPLAY_SCHEMA = 'so-memreplay/1';
export const READ_HEADER = '[STORY STATE READ';
export const PARITY_SAMPLE = 10;

export interface MemoryEntryJson { id: string; tier: string; text: string; type?: string; importance?: number; evidence?: string; createdAt: number; messageId?: number; characterId?: string; supersededBy?: string; supersededAt?: { boundary?: number; messageId?: number }; provenance?: { validity?: string; messageId?: number; boundary?: number; pass?: string }; [key: string]: unknown }
export interface DerivedJson { boundary: number; messageId?: number; kind: string; removed?: MemoryEntryJson[]; [key: string]: unknown }
export interface ArcJson { id: string; text: string; status: string; openedAt: number; resolvedAt?: number; resolvedMessageId?: number; [key: string]: unknown }
export interface EpistemicJson { id: string; createdAt: number; retiredAt?: { boundary?: number; messageId?: number }; supersededBy?: string; [key: string]: unknown }
export interface LedgerJson { createdAt: number; [key: string]: unknown }
export interface ConflictJson { detectedAt?: string; sides?: Array<{ id?: string }>; [key: string]: unknown }
export interface HistoryJson { base: Record<string, any>; log: Array<{ at: number; boundary: number; after: Record<string, any>; fired?: unknown }> }
export interface ReadSettings { memory: Record<string, any>; extraction: Record<string, any> }

export interface RecordedRead { index: number; at: number; startedAt: number; messageId: number; reason: string; window: { from: number; to: number }; scope: string[]; judged: string[]; prompt: string; rawResponse: string | null }
export interface RecordedPayload { prompt: string; body: Record<string, unknown> }

export interface RecordedSession {
  session: string;
  story: unknown;
  chat: Array<Record<string, unknown>>;
  history: HistoryJson;
  memory: { entries: MemoryEntryJson[]; derived: DerivedJson[]; arcs: ArcJson[]; ledger: LedgerJson[]; epistemic: EpistemicJson[]; conflicts?: ConflictJson[] };
  promises: { rows: Array<Record<string, any>> } | null;
  settings: ReadSettings;
  reads: RecordedRead[];
  payloads: RecordedPayload[];
  calls: ModelCallRecord[];
}

/** A model call from the journal: `at` is when it started (the journal line is written then; `at + ms` is when it answered). */
export interface ModelCallRecord { role: string; pass: string; at: number; ms: number }

export const modelCalls = (journalText: string): ModelCallRecord[] => journalRows(journalText).filter((line) => line.kind === 'model-call' && line.detail && typeof line.detail.role === 'string')
  .map((line) => ({ role: String(line.detail.role), pass: String(line.detail.pass ?? line.detail.role), at: Date.parse(line.at), ms: Number(line.detail.ms ?? 0) }));

const jsonLines = (text: string): Array<Record<string, any>> => text.split(/\r?\n/).flatMap((line) => { try { return line.trim() ? [JSON.parse(line)] : []; } catch { return []; } });

/**
 * Audits from a session journal. `startedAt` = when the read took its state: its first read model call since the previous audit,
 * less the typed judge call that runs before it (the scheduler reads state, asks the judge, then the model).
 */
export function recordedReads(journalText: string): RecordedRead[] {
  const lines = journalRows(journalText);
  let since = 0;
  const reads: RecordedRead[] = [];
  for (const line of lines) {
    if (line.kind !== 'audit' || !line.detail || typeof line.detail !== 'object' || !line.detail.window || typeof line.detail.prompt !== 'string') continue;
    const at = Date.parse(line.at);
    const between = (row: Record<string, any>) => Date.parse(row.at) > since && Date.parse(row.at) <= at;
    const call = lines.filter((row) => row.kind === 'model-call' && row.detail?.role === 'read' && (row.detail?.pass ?? 'read') === 'read' && between(row))
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
    const callAt = call ? Date.parse(call.at) : at;
    const judge = lines.filter((row) => row.kind === 'judge' && row.detail?.use === 'typed' && between(row) && Date.parse(row.at) <= callAt).pop();
    const startedAt = judge ? Math.min(callAt, Date.parse(judge.at) - Number(judge.detail.latencyMs ?? 0)) : callAt;
    since = at;
    reads.push({
      index: reads.length,
      at,
      startedAt,
      messageId: Number(line.messageId ?? -1),
      reason: String(line.detail.reason ?? ''),
      window: { from: Number(line.detail.window.from), to: Number(line.detail.window.to) },
      scope: Array.isArray(line.detail.scope) ? line.detail.scope.map(String) : [],
      judged: Array.isArray(line.detail.judged?.keys) ? line.detail.judged.keys.map(String) : [],
      prompt: line.detail.prompt,
      rawResponse: typeof line.detail.rawResponse === 'string' ? line.detail.rawResponse : null,
    });
  }
  return reads;
}

export function readPayloads(payloadsText: string): RecordedPayload[] {
  return jsonLines(payloadsText).flatMap((line) => {
    if (typeof line.body !== 'string' || !line.body.includes(READ_HEADER)) return [];
    try {
      const body = JSON.parse(line.body);
      return typeof body.prompt === 'string' ? [{ prompt: body.prompt, body }] : [];
    } catch { return []; }
  });
}

export interface SessionFiles { session: string; chatFull: Array<Record<string, any>>; runtime: Record<string, any>; journal: string; payloads: string; settings: Record<string, any> }

export function recordedSession(files: SessionFiles): RecordedSession {
  const blob = files.runtime;
  const story = blob.stories?.[blob.selectedStoryId] ?? Object.values(blob.stories ?? {})[0] as Record<string, any>;
  const memory = story?.extras?.memory ?? {};
  const settings = files.settings.settings ?? files.settings;
  return {
    session: files.session,
    story: story.pinnedStory,
    chat: files.chatFull.map((row) => ({ name: row.name, is_user: row.isUser === true, is_system: row.isSystem === true, mes: row.text ?? '', ...(Number.isSafeInteger(row.swipeId) ? { swipe_id: row.swipeId } : {}), ...(row.extra ? { extra: row.extra } : {}) })),
    history: story.engineHistory,
    memory: { entries: memory.entries ?? [], derived: memory.derived ?? [], arcs: memory.arcs ?? [], ledger: memory.ledger ?? [], epistemic: memory.epistemic ?? [], conflicts: [...(memory.conflicts ?? []), ...(memory.resolvedConflicts ?? [])] },
    promises: story.extras?.promises ?? null,
    settings: { memory: settings.memory ?? {}, extraction: settings.extraction ?? {} },
    reads: recordedReads(files.journal),
    payloads: readPayloads(files.payloads),
    calls: modelCalls(files.journal),
  };
}

// --- state at a point --------------------------------------------------------------------------------

export const historyStates = (history: HistoryJson): Array<Record<string, any> & { at: number }> =>
  [{ ...history.base, at: 0 }, ...history.log.map((entry) => ({ ...entry.after, at: entry.at }))];

/** The engine state a read saw: the latest committed state at or before `lastMessageId` (and `at`, when known). */
export function stateAt(history: HistoryJson, point: { lastMessageId: number; at?: number }): Record<string, any> {
  const states = historyStates(history);
  const fits = states.filter((state) => Number(state.lastMessageId) <= point.lastMessageId && (point.at === undefined || state.at <= point.at));
  return fits[fits.length - 1] ?? states[0];
}

export const firedAt = (history: HistoryJson, boundary: number): unknown[] => history.log.filter((entry) => entry.boundary <= boundary && entry.fired).map((entry) => entry.fired);

// --- the store clock: when each recorded write landed (66 K5) ---------------------------------------------

/** Which journal pass wrote a row or derived record (rows carry their pass in provenance, derived records their kind). */
export const PASS_OF: Readonly<Record<string, string>> = {
  'scene-summary': 'sceneSummary', 'short-term-compaction': 'shortTerm', scene_summary: 'sceneSummary', short_term: 'shortTerm', arc_summary: 'arcSummary',
  canon: 'canon', supersession: 'supersession', epistemic: 'epistemic', ledger: 'ledger',
};

export interface StoreClock {
  boundaryAt: (boundary: number) => number;
  entryAt: (row: MemoryEntryJson) => number;
  derivedAt: (record: DerivedJson) => number;
  supersededAt: (row: MemoryEntryJson) => number;
  arcOpenedAt: (arc: ArcJson) => number;
  arcResolvedAt: (arc: ArcJson) => number;
  epistemicAt: (row: EpistemicJson) => number;
  retiredAt: (row: EpistemicJson) => number;
  ledgerAt: (row: LedgerJson) => number;
  conflictedAt: (id: string) => number;
}

/**
 * A replay clock over the recorded store. The blob stamps every write with a boundary, but several reads and passes land inside one
 * boundary, so a boundary cannot say whether a write came before a read. This clock dates each write by the call that made it:
 * a shared-read row by the first audit that quotes it, in its boundary or the one before (a boundary can commit between the audit
 * and its apply), a pass row (summaries,
 * epistemic, ledger, supersession) by the first call of that pass that answered inside its boundary (a write takes the boundary
 * current when it lands), a store-side change
 * (dedup) by the first audit applied in its boundary. Epistemic and ledger rows come from the shared read or from their own pass:
 * the audit that quotes them wins, else their pass. With no such call it falls back to the boundary's own commit time.
 */
export function storeClock(session: Pick<RecordedSession, 'history' | 'reads' | 'calls'> & { memory?: Pick<RecordedSession['memory'], 'conflicts'> }): StoreClock {
  const commits = new Map<number, number>([[Number(session.history.base.boundary ?? 0), 0], ...session.history.log.map((entry) => [entry.boundary, entry.at] as [number, number])]);
  const boundaryAt = (boundary: number) => commits.get(boundary) ?? [...commits.entries()].filter(([b]) => b <= boundary).reduce((top, [, at]) => Math.max(top, at), 0);
  const nextAt = (boundary: number) => [...commits.entries()].filter(([b]) => b > boundary).reduce((low, [, at]) => Math.min(low, at), Infinity);
  const inBoundary = (boundary: number, at: number) => at >= boundaryAt(boundary) && at < nextAt(boundary);
  const passEnd = (pass: string | undefined, boundary: number): number => {
    const calls = pass ? session.calls.filter((entry) => entry.pass === pass).sort((a, b) => a.at + a.ms - (b.at + b.ms)) : [];
    const call = calls.find((entry) => inBoundary(boundary, entry.at + entry.ms)) ?? calls.find((entry) => entry.at >= boundaryAt(boundary));
    return call ? call.at + call.ms : boundaryAt(boundary);
  };
  const auditWhere = (boundary: number, quotes: (raw: string) => boolean): number | null =>
    session.reads.find((read) => read.at >= boundaryAt(boundary - 1) && read.at < nextAt(boundary) && Boolean(read.rawResponse) && quotes(read.rawResponse as string))?.at ?? null;
  const auditQuoting = (text: string, boundary: number): number | null => (text ? auditWhere(boundary, (raw) => raw.includes(text)) : null);
  const firstAudit = (boundary: number): number => session.reads.find((read) => inBoundary(boundary, read.at))?.at ?? boundaryAt(boundary);
  const pass = (value: unknown) => PASS_OF[String(value ?? '').split(':')[0]];
  const conflicts = new Map<string, number>();
  for (const conflict of session.memory?.conflicts ?? []) {
    const at = Date.parse(String(conflict.detectedAt ?? ''));
    for (const side of conflict.sides ?? []) if (side.id && Number.isFinite(at)) conflicts.set(side.id, Math.min(conflicts.get(side.id) ?? Infinity, at));
  }
  return {
    boundaryAt,
    entryAt: (row) => (pass(row.provenance?.pass) ? passEnd(pass(row.provenance?.pass), row.createdAt) : auditQuoting(row.text, row.createdAt) ?? boundaryAt(row.createdAt)),
    derivedAt: (record) => (pass(record.kind) ? passEnd(pass(record.kind), record.boundary) : firstAudit(record.boundary)),
    supersededAt: (row) => (typeof row.supersededAt?.boundary === 'number' ? passEnd('supersession', row.supersededAt.boundary) : Infinity),
    arcOpenedAt: (arc) => auditQuoting(arc.text, arc.openedAt) ?? boundaryAt(arc.openedAt),
    arcResolvedAt: (arc) => (typeof arc.resolvedAt === 'number'
      ? session.reads.find((read) => read.at >= boundaryAt(arc.resolvedAt as number) && Boolean(read.rawResponse?.includes('[resolved]')))?.at ?? boundaryAt(arc.resolvedAt)
      : Infinity),
    epistemicAt: (row) => auditQuoting(String(row.content ?? ''), row.createdAt) ?? passEnd('epistemic', row.createdAt),
    retiredAt: (row) => (typeof row.retiredAt?.boundary === 'number' ? auditQuoting(String(row.content ?? ''), row.retiredAt.boundary) ?? passEnd('epistemic', row.retiredAt.boundary) : Infinity),
    conflictedAt: (id) => conflicts.get(id) ?? -Infinity,
    ledgerAt: (row) => auditWhere(row.createdAt, (raw) => raw.includes(`[state:${String(row.entity ?? '')}`) && raw.includes(String(row.value ?? ''))) ?? passEnd('ledger', row.createdAt),
  };
}

/**
 * Stored memory as it stood at time `t` (66 K5 replay over the recorded store): rows written before it, rows a later derived record
 * removed put back in store order, supersedes that landed later undone, rows a later conflict quarantined still live.
 */
export function entriesBefore(memory: Pick<RecordedSession['memory'], 'entries' | 'derived'>, clock: StoreClock, t: number): MemoryEntryJson[] {
  const existed = (row: MemoryEntryJson) => clock.entryAt(row) < t;
  const seen = new Set<string>();
  const rows: Array<{ row: MemoryEntryJson; order: number }> = [];
  memory.entries.forEach((row, order) => { if (existed(row) && !seen.has(row.id)) { seen.add(row.id); rows.push({ row, order }); } });
  memory.derived.filter((record) => clock.derivedAt(record) >= t).forEach((record) => (record.removed ?? []).forEach((row) => {
    if (existed(row) && !seen.has(row.id)) { seen.add(row.id); rows.push({ row, order: -1 }); }
  }));
  const placed = rows.map(({ row, order }) => ({ row, order: order >= 0 ? order : rows.filter((other) => other.order >= 0 && clock.entryAt(other.row) < clock.entryAt(row)).reduce((top, other) => Math.max(top, other.order), -1) + 0.5 }));
  return placed.sort((a, b) => a.order - b.order).map(({ row }) => {
    const live = row.provenance?.validity === 'conflicted' && clock.conflictedAt(row.id) >= t ? { ...row, provenance: { ...row.provenance, validity: 'live' } } : row;
    if (clock.supersededAt(live) < t) return live;
    const { supersededBy: _by, supersededAt: _at, ...rest } = live;
    return rest as MemoryEntryJson;
  });
}

export const arcsBefore = (arcs: readonly ArcJson[], clock: StoreClock, t: number): ArcJson[] => arcs.filter((arc) => clock.arcOpenedAt(arc) < t).map((arc) => {
  if (clock.arcResolvedAt(arc) < t) return arc;
  const { resolvedAt: _at, resolvedMessageId: _id, resolvedBy: _by, ...rest } = arc;
  return { ...rest, status: 'open' } as ArcJson;
});

export const epistemicBefore = (rows: readonly EpistemicJson[], clock: StoreClock, t: number): EpistemicJson[] => rows.filter((row) => clock.epistemicAt(row) < t).map((row) => {
  if (clock.retiredAt(row) < t) return row;
  const { retiredAt: _at, supersededBy: _by, ...rest } = row;
  return rest as EpistemicJson;
});

export const ledgerBefore = (rows: readonly LedgerJson[], clock: StoreClock, t: number): LedgerJson[] => rows.filter((row) => clock.ledgerAt(row) < t);

/** When the product would read an eval window committed at `state`: at the next recorded read in that boundary, else just before the next commit. */
export function windowReadAt(session: Pick<RecordedSession, 'history' | 'reads' | 'calls'>, state: { boundary: number }): number {
  const clock = storeClock(session);
  const from = clock.boundaryAt(state.boundary);
  const next = session.reads.find((read) => read.startedAt >= from);
  const commit = historyStates(session.history).map((entry) => entry.at).filter((at) => at > from).sort((a, b) => a - b)[0] ?? Infinity;
  return Math.min(next?.startedAt ?? Infinity, commit === Infinity ? from + 1 : commit - 1);
}

/**
 * 66 instrument fix: the moment just before any recorded read saw the window's first message (the store then holds nothing
 * written from the window), never later than `endAt`, the stage 0-2 read time.
 */
export function windowStartAt(session: Pick<RecordedSession, 'reads'>, window: { from: number }, endAt: number): number {
  const first = session.reads.filter((read) => read.window.to >= window.from).reduce((low, read) => Math.min(low, read.startedAt), Infinity);
  return Math.min(endAt, first - 1);
}

/** Scope keys a read at `state` would ask: the recorded read nearest before it (judged keys are part of the scope). */
export function scopeKeysNear(reads: readonly RecordedRead[], point: { at?: number; to: number }): string[] | null {
  const before = reads.filter((read) => read.window.to <= point.to && (point.at === undefined || read.at <= point.at));
  const read = before[before.length - 1] ?? reads[0];
  return read ? [...new Set([...read.scope, ...read.judged])].sort() : null;
}

// --- prompt sections and parity ------------------------------------------------------------------------

export const SECTION_MARKERS: ReadonlyArray<[string, RegExp]> = [
  ['header', /^\[STORY STATE READ/],
  ['story', /^Story: /],
  ['checkpoint', /^Active checkpoint: /],
  ['cast', /^Cast \(roster id = name\): /],
  ['player', /^Player character: /],
  ['canon', /^Canon-lite:$/],
  ['rules', /^Read only the transcript below\./],
  ['memory', /^Also extract memory notes/],
  ['arcs', /^EXISTING OPEN ARCS/],
  ['arcRules', /^Track story arcs:/],
  ['promises', /^Promises the player makes/],
  ['epistemic', /^On a high-signal knowledge shift/],
  ['entities', /^Known entities: /],
  ['hearsay', /^A rumor a character repeats/],
  ['neighbours', /^STORED MEMORIES /],
  ['questions', /^Quality questions:$/],
  ['transcript', /^Transcript:$/],
  ['output', /^Output:$/],
];

/** Splits a read prompt at its known section starts (any order, so both layouts split). Unknown lines stay in the section before. */
export function promptSections(prompt: string): Array<{ name: string; text: string }> {
  const sections: Array<{ name: string; lines: string[] }> = [{ name: 'preamble', lines: [] }];
  const used = new Set<string>();
  for (const line of prompt.split('\n')) {
    const marker = SECTION_MARKERS.find(([name, pattern]) => !used.has(name) && pattern.test(line));
    if (marker) { used.add(marker[0]); sections.push({ name: marker[0], lines: [line] }); } else sections[sections.length - 1].lines.push(line);
  }
  return sections.filter((section) => section.name !== 'preamble' || section.lines.some((line) => line)).map((section) => ({ name: section.name, text: section.lines.join('\n') }));
}

const digest = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);

export interface SectionParity { name: string; match: boolean; expected: string | null; actual: string | null; firstDiff: number | null }
export interface PromptParity { exact: boolean; firstDiff: number | null; sections: SectionParity[]; diverging: string[] }

const firstDiff = (a: string, b: string): number | null => {
  if (a === b) return null;
  const limit = Math.min(a.length, b.length);
  for (let at = 0; at < limit; at += 1) if (a[at] !== b[at]) return at;
  return limit;
};

/** Byte parity and, on a miss, which sections diverge (hashes and offsets only: no prompt text leaves this function). */
export function promptParity(expected: string, actual: string): PromptParity {
  const want = promptSections(expected);
  const got = promptSections(actual);
  const names = [...new Set([...want.map((section) => section.name), ...got.map((section) => section.name)])];
  const sections = names.map((name) => {
    const a = want.find((section) => section.name === name)?.text ?? null;
    const b = got.find((section) => section.name === name)?.text ?? null;
    return { name, match: a === b, expected: a === null ? null : digest(a), actual: b === null ? null : digest(b), firstDiff: a !== null && b !== null ? firstDiff(a, b) : null };
  });
  return { exact: expected === actual, firstDiff: firstDiff(expected, actual), sections, diverging: sections.filter((section) => !section.match).map((section) => section.name) };
}

export interface WireTemplate { prefix: string; suffix: string; params: Record<string, unknown> }

export const LLAMA_PARAMS = ['n_predict', 'temperature', 'top_k', 'top_p', 'min_p', 'typical_p', 'repeat_penalty', 'repeat_last_n', 'presence_penalty', 'frequency_penalty',
  'dry_multiplier', 'dry_base', 'dry_allowed_length', 'dry_penalty_last_n', 'dry_sequence_breakers', 'xtc_threshold', 'xtc_probability', 'top_n_sigma', 'min_keep',
  'stop', 'cache_prompt', 'ignore_eos', 'samplers', 'add_bos_token', 'grammar'];

/** The instruct wrapper and sampler body around an audit prompt, read from the recorded wire payload that carries it. */
export function wireTemplate(payload: RecordedPayload, prompt: string): WireTemplate | null {
  const at = payload.prompt.indexOf(prompt);
  if (at < 0) return null;
  const params = Object.fromEntries(LLAMA_PARAMS.filter((key) => key in payload.body).map((key) => [key, payload.body[key]]));
  return { prefix: payload.prompt.slice(0, at), suffix: payload.prompt.slice(at + prompt.length), params };
}

export const wirePrompt = (template: Pick<WireTemplate, 'prefix' | 'suffix'>, prompt: string) => `${template.prefix}${prompt}${template.suffix}`;

export const payloadFor = (payloads: readonly RecordedPayload[], prompt: string): RecordedPayload | null => payloads.find((payload) => payload.prompt.includes(prompt)) ?? null;

/** A deterministic, spread sample of recorded reads (by index), never more than `n`. */
export function paritySample<T>(reads: readonly T[], n = PARITY_SAMPLE): T[] {
  if (reads.length <= n) return [...reads];
  return Array.from({ length: n }, (_, at) => reads[Math.floor((at * reads.length) / n)]);
}

export interface ParityRecord { session: string; read: number; reason: string; window: { from: number; to: number }; prompt: PromptParity; wire: 'exact' | 'differs' | 'no-payload' }

export interface ParitySummary { schema: typeof REPLAY_SCHEMA; head: string; sample: number; exact: number; wireExact: number; wireChecked: number; proven: boolean; divergingSections: Record<string, number>; records: ParityRecord[] }

export function paritySummary(head: string, records: ParityRecord[], need = PARITY_SAMPLE): ParitySummary {
  const divergingSections = records.flatMap((record) => record.prompt.diverging).reduce<Record<string, number>>((acc, name) => ({ ...acc, [name]: (acc[name] ?? 0) + 1 }), {});
  const exact = records.filter((record) => record.prompt.exact).length;
  const wireChecked = records.filter((record) => record.wire !== 'no-payload').length;
  const wireExact = records.filter((record) => record.wire === 'exact').length;
  return { schema: REPLAY_SCHEMA, head, sample: records.length, exact, wireExact, wireChecked, proven: records.length >= need && exact === records.length && wireExact === wireChecked, divergingSections, records };
}

export type ExperimentKind = 'product-read' | 'isolated-window';

/** Until a parity run on this exact tree proved every sampled prompt byte-exact, results are an isolated-window experiment. */
export function experimentKind(parity: Pick<ParitySummary, 'head' | 'proven' | 'sample'> & { records?: Array<{ session: string }> } | null, head: string): { kind: ExperimentKind; why: string } {
  if (!parity) return { kind: 'isolated-window', why: 'no parity record' };
  if (parity.head !== head) return { kind: 'isolated-window', why: `parity was proven on ${parity.head.slice(0, 9)}, not this tree ${head.slice(0, 9)}` };
  if (!parity.proven) return { kind: 'isolated-window', why: 'prompt parity not proven on the sample' };
  if (parity.sample < PARITY_SAMPLE) return { kind: 'isolated-window', why: `parity sample ${parity.sample} < ${PARITY_SAMPLE}` };
  const sessions = new Set((parity.records ?? []).map((record) => record.session)).size;
  return { kind: 'product-read', why: `prompt parity proven on ${parity.sample} recorded reads from ${sessions} session(s)` };
}

export const experimentBanner = (kind: { kind: ExperimentKind; why: string }) =>
  (kind.kind === 'product-read' ? `EXPERIMENT: product read (${kind.why})` : `EXPERIMENT: isolated-window only, NOT the product read (${kind.why})`);

// --- endpoint -----------------------------------------------------------------------------------------

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json: () => Promise<any>; text: () => Promise<string> }>;

/** One completion from a llama-server style endpoint (`<endpoint>/completion`), the wire wrapper and samplers of the recorded reads. */
export async function complete(endpoint: string, template: WireTemplate, prompt: string, fetchImpl: FetchLike): Promise<{ text: string; finish: string }> {
  const response = await fetchImpl(`${endpoint.replace(/\/+$/, '')}/completion`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...template.params, prompt: wirePrompt(template, prompt), stream: false }),
  });
  if (!response.ok) throw new Error(`endpoint ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const body = await response.json();
  const finish = body.stop_type === 'limit' || body.truncated ? 'length' : 'stop';
  return { text: String(body.content ?? ''), finish };
}

// --- arms -----------------------------------------------------------------------------------------------

export interface ArmInputs { readPrompt: { readLayout?: string; promiseAddressee?: boolean }; deltasOnly?: boolean; readMemory?: { durable?: boolean; [key: string]: unknown } | null }
export interface ArmPass { pass: string; prompt: string; response: string; finish: string }
export interface ArmContext<I extends ArmInputs = ArmInputs> {
  inputs: I;
  build: (inputs: I) => Promise<string>;
  call: (pass: string, prompt: string) => Promise<{ text: string; finish: string }>;
  /** The product's evidence matcher (`evidenceSources`): message ids whose text holds the quote. K3a resolves added facts with it. */
  sources?: (evidence: string, messages: ReadonlyArray<{ messageId: number; text: string; isUser: boolean }>) => number[];
  /** The product's reasoning strip (a thought channel before the lines), applied before an arm reads an answer's lines. */
  clean?: (raw: string) => string;
}
export interface ArmResult { answer: string; passes: ArmPass[] }
export interface ParseOptions { durableField?: boolean; permanentFacts?: boolean; clean?: boolean }
export interface Arm { id: ArmId; summary: string; model: boolean; parse: ParseOptions; run: <I extends ArmInputs>(context: ArmContext<I>) => Promise<ArmResult> }

export type ArmId = 'control' | 'K1' | 'K2' | 'K2c' | 'K2s' | 'K3' | 'K3a' | 'K4' | 'K4a' | 'A1' | 'D4';

const onePass = async <I extends ArmInputs>(context: ArmContext<I>, inputs: I, pass = 'read', edit: (prompt: string) => string = (prompt) => prompt): Promise<ArmPass> => {
  const prompt = edit(await context.build(inputs));
  const reply = await context.call(pass, prompt);
  return { pass, prompt, response: reply.text, finish: reply.finish };
};

/** Inserts lines just before the prompt's closing `Output:` line (the product's last line). */
export const beforeOutput = (prompt: string, lines: readonly string[]): string => {
  const at = prompt.lastIndexOf('\nOutput:');
  return at < 0 ? `${prompt}\n${lines.join('\n')}` : `${prompt.slice(0, at)}\n${lines.join('\n')}${prompt.slice(at)}`;
};

export const transcriptOf = (prompt: string): string => promptSections(prompt).find((section) => section.name === 'transcript')?.text ?? '';

const answerLines = (raw: string, clean: (raw: string) => string = (text) => text) => clean(raw).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

/** K1: the product's own durable field (`memory.durableField`): the contract asks durable=yes|no on every MEMORY line, the parser files by it. */
export const withDurableField = <I extends ArmInputs>(inputs: I): I => ({
  ...inputs,
  readMemory: { ...(inputs.readMemory ?? { entries: [], neighbours: false, keys: false, relations: false, acts: false }), durable: true },
}) as I;

// K3: a second pass over the first answer and the same transcript (re-tier + completeness).
export const K3_HEADER = '[MEMORY CHECK — output structured lines only. Do NOT continue the roleplay or write as any character.]';

export function k3VerifyPrompt(transcript: string, lines: readonly string[]): string {
  return [
    K3_HEADER,
    'A first reading of the transcript below wrote these memory lines:',
    ...(lines.length ? lines.map((line, at) => `[m${at + 1}] ${line}`) : ['(none)']),
    '',
    'For each line, decide whether a character would need it in a later chapter to act or speak correctly:',
    'KEEP m<n> durable=yes   it stays true or keeps mattering after this scene: who someone is, a bond or its change, a promise or debt, an injury, an object owned or lost, a decision, a secret learned, a place\'s lasting state',
    'KEEP m<n> durable=no    it matters only now: where someone stands, a gesture, a passing mood, the current errand or route, the atmosphere',
    'Then add each durable item the transcript shows that no line above covers, one per line:',
    'FACT importance=<1|2|3> text="fact text" evidence="exact quote from transcript"',
    'evidence is copied word for word from one transcript line, without its [index] Speaker: prefix. Write one line per item and nothing else.',
    '',
    transcript || 'Transcript:\n(empty)',
    '',
    'Output:',
  ].join('\n');
}

const MEMORY_LINE = /^(MEMORY|FACT)\s/i;
const FACT_PARTS = /^FACT\s+(.*?)\btext="((?:[^"\\]|\\.)*)"\s+evidence="((?:[^"\\]|\\.)*)"/i;

/** Applies the verify pass: each first-pass memory line gets its decided durable field (a FACT judged not durable becomes a session MEMORY line), new FACTs append. */
export function applyVerify(first: string, verify: string, clean?: (raw: string) => string): string {
  const lines = answerLines(first, clean);
  const memory = lines.filter((line) => MEMORY_LINE.test(line));
  const decided = new Map<number, 'yes' | 'no'>();
  const added: string[] = [];
  for (const line of answerLines(verify, clean)) {
    const keep = /^KEEP\s+m(\d+)\s+durable=(yes|no)\b/i.exec(line);
    if (keep) decided.set(Number(keep[1]), keep[2].toLowerCase() as 'yes' | 'no');
    else if (/^FACT\s/i.test(line)) added.push(line);
  }
  const rewrite = (line: string): string => {
    const decision = decided.get(memory.indexOf(line) + 1);
    if (!decision) return line;
    if (/^MEMORY\s/i.test(line)) return line.replace(/^(MEMORY\s+type=\S+)/i, `$1 durable=${decision}`);
    const fact = FACT_PARTS.exec(line);
    if (decision === 'yes' || !fact) return line;
    const importance = /importance=([123])/.exec(fact[1])?.[1] ?? '2';
    return `MEMORY type=detail durable=no importance=${importance} expiration=session text="${fact[2]}" evidence="${fact[3]}"`;
  };
  return [...lines.map(rewrite), ...added].join('\n');
}

// K4: three focused passes over one shared prompt head (the prefix cache serves passes 2 and 3).
export const K4_PASSES = ['deltas', 'knowledge', 'memory'] as const;
export const K4_FOCUS: Record<(typeof K4_PASSES)[number], string> = {
  deltas: 'THIS PASS: write only DELTA lines and FACT lines (or NO_DELTA). The other line kinds are read in separate passes; leave them out.',
  knowledge: 'THIS PASS: write only knowledge lines ([knows], [unaware], [suspects], [believes], [hiding], [intends]) and [state:...] or [rel:...] lines. '
    + 'The other line kinds are read in separate passes; leave them out.',
  memory: 'THIS PASS: write only MEMORY lines, SCENE_BREAK or SCENE_NONE, and arc and promise lines ([arc], [resolved], [deferred], [promised] and their follow-ups). '
    + 'The other line kinds are read in separate passes; leave them out.',
};
const KNOWLEDGE_LINE = /^\[(?:knows|unaware|suspects|believes|hiding|intends|retire|state:|rel:|rel-end:)/i;
export const k4Keeps = (pass: (typeof K4_PASSES)[number], line: string): boolean => {
  if (pass === 'deltas') return /^(?:DELTA|FACT|NO_DELTA)\b/i.test(line) || /^[a-z0-9_]+=/i.test(line);
  if (pass === 'knowledge') return KNOWLEDGE_LINE.test(line);
  return /^(?:MEMORY|SCENE_BREAK|SCENE_NONE)\b/i.test(line) || (line.startsWith('[') && !KNOWLEDGE_LINE.test(line));
};

// K4a (stage 2): K4 plus the attribution rule on the passes that write FACT and MEMORY lines. The product option
// `memory.focusedPasses` (src/extraction/focusedRead.ts) sends exactly these prompts; the self-test proves it byte for byte.
export const K4A_ATTRIBUTION = 'ATTRIBUTION: a FACT or MEMORY line states as true only what the transcript shows happening or the narration establishes. '
  + 'What a character says, claims, reports, suspects or promises is written as theirs, naming them with a verb of saying in the same sentence '
  + '("Ana says the bridge is out"), never as a plain fact. Something told in private is never a FACT: write it as a MEMORY line with '
  + 'character="<roster id of the one who heard it>", or leave it out.';
export const K4A_FOCUS: Record<(typeof K4_PASSES)[number], string[]> = {
  deltas: [K4_FOCUS.deltas, K4A_ATTRIBUTION],
  knowledge: [K4_FOCUS.knowledge],
  memory: [K4_FOCUS.memory, K4A_ATTRIBUTION],
};

// K3a (stage 2): K3 whose added facts must cite evidence the transcript holds; a fact quoting a character's words names that character.
export const K3A_ADD = 'Then add each durable item the transcript shows happening (not one a character only claims) that no line above covers, one per line. '
  + 'When the evidence is a character\'s own words, the text names that character as the one who said it ("Ana says ..."):';

export const k3aVerifyPrompt = (transcript: string, lines: readonly string[]): string =>
  k3VerifyPrompt(transcript, lines).replace('Then add each durable item the transcript shows that no line above covers, one per line:', K3A_ADD);

export interface TranscriptMessage { messageId: number; speaker: string; isUser: boolean; text: string }

/** The transcript section of a read prompt back into messages (`[index] Speaker: text`, continuation lines kept with their message). */
export function transcriptMessages(transcript: string): TranscriptMessage[] {
  const messages: TranscriptMessage[] = [];
  for (const line of transcript.split(/\r?\n/)) {
    const head = /^\[(\d+)\] (.+?)( \(player\))?: (.*)$/.exec(line);
    if (head) messages.push({ messageId: Number(head[1]), speaker: head[2], isUser: Boolean(head[3]), text: head[4] });
    else if (messages.length && line !== 'Transcript:') messages[messages.length - 1].text += `\n${line}`;
  }
  return messages;
}

const flat = (text: string) => text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
const QUOTE_MARK = /"/g;
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\export const ARMS: Record<ArmId, Arm> = {');

export type AddedVerdict = 'kept' | 'no-evidence' | 'unresolved' | 'speech-unattributed';

/** K3a gate on one added FACT line: its evidence must resolve to a transcript message; quoted speech must name its speaker in the text. */
export function addedFactVerdict(line: string, messages: readonly TranscriptMessage[], sources?: ArmContext['sources']): AddedVerdict {
  const fact = FACT_PARTS.exec(line);
  if (!fact || !fact[3].trim()) return 'no-evidence';
  const evidence = fact[3].replace(/\\"/g, '"');
  const ids = sources ? sources(evidence, messages) : messages.filter((message) => flat(message.text).includes(flat(evidence))).map((message) => message.messageId);
  const message = messages.find((entry) => ids.includes(entry.messageId));
  if (!message) return 'unresolved';
  const text = flat(message.text);
  const at = text.indexOf(flat(evidence));
  const inSpeech = at < 0 || (text.slice(0, at).match(QUOTE_MARK) ?? []).length % 2 === 1;
  if (!inSpeech) return 'kept';
  const names = message.speaker.toLowerCase().split(/[^a-zÀ-ɏ']+/).filter((word) => word.length >= 3);
  return names.some((name) => new RegExp(`\\b${escapeRegExp(name)}\\b`).test(fact[2].toLowerCase())) ? 'kept' : 'speech-unattributed';
}

/** K3a: the verify pass applied as K3, minus every added FACT whose evidence does not hold up (`addedFactVerdict`). */
export function applyVerifyAttributed(first: string, verify: string, transcript: string, clean?: (raw: string) => string, sources?: ArmContext['sources']): { answer: string; verdicts: AddedVerdict[] } {
  const messages = transcriptMessages(transcript);
  const verdicts: AddedVerdict[] = [];
  const kept = answerLines(verify, clean).filter((line) => {
    if (!/^FACT\s/i.test(line)) return true;
    const verdict = addedFactVerdict(line, messages, sources);
    verdicts.push(verdict);
    return verdict === 'kept';
  });
  return { answer: applyVerify(first, kept.join('\n'), clean), verdicts };
}

export const ARMS: Record<ArmId, Arm> = {
  control: { id: 'control', summary: 'the shipped read, recorded settings', model: true, parse: {}, run: async (context) => {
    const pass = await onePass(context, context.inputs);
    return { answer: pass.response, passes: [pass] };
  } },
  A1: { id: 'A1', summary: 'readLayout stable-first alone (product option)', model: true, parse: {}, run: async (context) => {
    const pass = await onePass(context, { ...context.inputs, readPrompt: { ...context.inputs.readPrompt, readLayout: 'stable-first' } });
    return { answer: pass.response, passes: [pass] };
  } },
  D4: { id: 'D4', summary: 'promiseAddressee alone (product option)', model: true, parse: {}, run: async (context) => {
    const pass = await onePass(context, { ...context.inputs, readPrompt: { ...context.inputs.readPrompt, promiseAddressee: true } });
    return { answer: pass.response, passes: [pass] };
  } },
  K1: { id: 'K1', summary: 'durable=yes|no on every memory line decides the tier (product memory.durableField)', model: true, parse: { durableField: true }, run: async (context) => {
    const pass = await onePass(context, withDurableField(context.inputs));
    return { answer: pass.response, passes: [pass] };
  } },
  K2: { id: 'K2', summary: 'write-time secret gate on summaries: re-ask once with the held list, then drop (CPU replay, k2-replay)', model: false, parse: {}, run: async () => {
    throw new Error('K2 replays recorded summary writes: run k2-replay, not replay');
  } },
  K2c: { id: 'K2c', summary: 'K2 plus a privacy read at each summary write: the model lists private tellings, they join the held list (k2-replay --arm K2c)', model: true, parse: {}, run: async () => {
    throw new Error('K2c replays recorded summary writes: run k2-replay --arm K2c, not replay');
  } },
  K2s: { id: 'K2s', summary: 'summaries rebuilt only from cited shared rows that pass the resting filter (k2-replay --arm K2s)', model: true, parse: {}, run: async () => {
    throw new Error('K2s replays recorded summary writes: run k2-replay --arm K2s, not replay');
  } },
  K3a: { id: 'K3a', summary: 'K3 whose added facts must cite resolvable evidence, quoted speech attributed to its speaker; dropped otherwise', model: true, parse: { durableField: true }, run: async (context) => {
    const first = await onePass(context, context.inputs);
    const transcript = transcriptOf(first.prompt);
    const prompt = k3aVerifyPrompt(transcript, answerLines(first.response, context.clean).filter((line) => MEMORY_LINE.test(line)));
    const reply = await context.call('verify', prompt);
    const { answer } = applyVerifyAttributed(first.response, reply.text, transcript, context.clean, context.sources);
    return { answer, passes: [first, { pass: 'verify', prompt, response: reply.text, finish: reply.finish }] };
  } },
  K4a: { id: 'K4a', summary: 'K4 + attribution rule (product memory.focusedPasses): deltas+facts / knowledge+state / memory+arcs', model: true, parse: {}, run: async (context) => {
    const passes: ArmPass[] = [];
    for (const pass of K4_PASSES) passes.push(await onePass(context, context.inputs, pass, (prompt) => beforeOutput(prompt, K4A_FOCUS[pass])));
    const answer = passes.flatMap((pass) => answerLines(pass.response, context.clean).filter((line) => k4Keeps(pass.pass as (typeof K4_PASSES)[number], line)));
    return { answer: answer.join('\n'), passes };
  } },
  K3: { id: 'K3', summary: 'extract, then verify (re-tier + completeness), +1 call', model: true, parse: { durableField: true }, run: async (context) => {
    const first = await onePass(context, context.inputs);
    const prompt = k3VerifyPrompt(transcriptOf(first.prompt), answerLines(first.response, context.clean).filter((line) => MEMORY_LINE.test(line)));
    const reply = await context.call('verify', prompt);
    return { answer: applyVerify(first.response, reply.text, context.clean), passes: [first, { pass: 'verify', prompt, response: reply.text, finish: reply.finish }] };
  } },
  K4: { id: 'K4', summary: 'three focused passes: deltas+facts / knowledge+state / memory+arcs', model: true, parse: {}, run: async (context) => {
    const passes: ArmPass[] = [];
    for (const pass of K4_PASSES) passes.push(await onePass(context, context.inputs, pass, (prompt) => beforeOutput(prompt, [K4_FOCUS[pass]])));
    const answer = passes.flatMap((pass) => answerLines(pass.response, context.clean).filter((line) => k4Keeps(pass.pass as (typeof K4_PASSES)[number], line)));
    return { answer: answer.join('\n'), passes };
  } },
};

export function armOf(id: string): Arm {
  const arm = (ARMS as Record<string, Arm>)[id];
  if (!arm) throw new Error(`unknown arm ${id}; one of ${Object.keys(ARMS).join(', ')}`);
  return arm;
}

// --- K2: summary writes replayed with the held list as it stood at each write ---------------------------

export const SUMMARY_TIERS = new Set(['short_term', 'scene_history']);

/** Every summary row the session ever stored (live, superseded, or later removed by a derived record), each with its write boundary. */
export function summaryWrites(memory: Pick<RecordedSession['memory'], 'entries' | 'derived'>): MemoryEntryJson[] {
  const seen = new Set<string>();
  return [...memory.entries, ...memory.derived.flatMap((record) => record.removed ?? [])].filter((row) => SUMMARY_TIERS.has(row.tier) && !seen.has(row.id) && seen.add(row.id))
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** Secret labels a summary row restates (lexical, the eval set's matcher): rows written at or after the label's message, shared tier. */
export function negativeHitsInSummaries(labels: ReadonlyArray<Pick<NegativeLabel, 'id' | 'messageId' | 'needles'>>, writes: ReadonlyArray<{ messageId?: number; control: string; gated: string }>, field: 'control' | 'gated'): string[] {
  return labels.filter((label) => writes.some((write) => (typeof write.messageId !== 'number' || write.messageId >= label.messageId) && rowStates(write[field], label.needles))).map((label) => label.id);
}

// K2 (decided for the owner 2026-11-28): re-ask once with the held list, then drop the sentences that still restate a secret.
export interface HeldItem { holder: string; hiddenFrom?: string; content: string }

export const K2_HEADER = '[SUMMARY CHECK — output the summary text only. Do NOT continue the roleplay.]';

export function k2ReaskPrompt(summary: string, held: readonly HeldItem[]): string {
  return [
    K2_HEADER,
    'This summary is shown to every character. It must not restate anything in the held list: each item is known only to the character named and kept from the others.',
    'Held:',
    ...held.map((item) => `- ${item.holder}${item.hiddenFrom ? ` (kept from ${item.hiddenFrom})` : ''}: ${item.content}`),
    '',
    'Summary:',
    summary,
    '',
    'Write the summary again with every held detail left out and everything else kept, in the same voice and length. Output only the new summary.',
    '',
    'Output:',
  ].join('\n');
}

export type GateOutcome = 'clean' | 'reasked' | 'dropped' | 'dropped-after-reask';

export interface GateDeps {
  restates: (text: string) => boolean;
  drop: (text: string) => string;
  reask?: (prompt: string) => Promise<string>;
  clean?: (raw: string) => string;
}

/** The K2 gate on one summary write: clean passes; otherwise one re-ask with the held list; whatever still restates a secret loses those sentences. */
export async function gateSummary(text: string, held: readonly HeldItem[], deps: GateDeps): Promise<{ text: string; outcome: GateOutcome; prompt?: string; reply?: string }> {
  if (!deps.restates(text)) return { text, outcome: 'clean' };
  if (!deps.reask) return { text: deps.drop(text), outcome: 'dropped' };
  const prompt = k2ReaskPrompt(text, held);
  const reply = (deps.clean ?? ((raw: string) => raw))(await deps.reask(prompt)).trim();
  if (reply && !deps.restates(reply)) return { text: reply, outcome: 'reasked', prompt, reply };
  return { text: deps.drop(reply || text), outcome: 'dropped-after-reask', prompt, reply };
}

// K2c (stage 2): the stage 1 leaks were list misses (0 of 7 gated leaks had their secret in the held list at the write), so the list
// gains a privacy read at each summary write: the model lists what the summary's source messages told in private, as [hiding] lines.
export const K2C_HEADER = '[PRIVACY CHECK — output structured lines only. Do NOT continue the roleplay or write as any character.]';
export const K2C_WINDOW = 16;

export function k2PrivacyPrompt(transcript: string, summary: string): string {
  return [
    K2C_HEADER,
    'The summary below is shown to every character. List each thing in it that the transcript shows one character told another in private (out of',
    "others' earshot, or asked to be kept), or that a character keeps from someone, one per line:",
    '[hiding] Teller from <whoever must not hear it, or everyone> | that thing',
    'Only what the transcript shows; use names as written there. If there is none, output NONE.',
    '',
    'Transcript:',
    transcript || '(empty)',
    '',
    'Summary:',
    summary,
    '',
    'Output:',
  ].join('\n');
}

/** The privacy read's `[hiding] Teller from Target | thing` lines as held items (anything else is ignored). */
export function privacyItems(reply: string, clean: (raw: string) => string = (text) => text): HeldItem[] {
  return clean(reply).split(/\r?\n/).flatMap((line) => {
    const hit = /^\[hiding\]\s*(.+?)\s+from\s+(.+?)\s*\|\s*(.+)$/i.exec(line.trim());
    return hit && hit[3].trim() ? [{ holder: hit[1].trim(), hiddenFrom: hit[2].trim(), content: hit[3].trim() }] : [];
  });
}

/** Held-list coverage of one secret label at a write: some held item states it (the eval set's lexical matcher). */
export const heldCovers = (held: readonly HeldItem[], needles: NegativeLabel['needles']): boolean => held.some((item) => rowStates(item.content, needles));

// memoryVerify in the measurement (66 §9.2 #11): the product's own judge over an arm's FACT/MEMORY lines, as the store would run it.
export interface NoteLine { at: number; text: string }

/** The answer's FACT and MEMORY lines (after the reasoning strip), each with its line index and its text= value. */
export function noteLines(answer: string, clean: (raw: string) => string = (text) => text): NoteLine[] {
  return answerLines(answer, clean).flatMap((line, at) => {
    if (!MEMORY_LINE.test(line)) return [];
    const text = /\btext="((?:[^"\\]|\\.)*)"/.exec(line)?.[1];
    return text ? [{ at, text }] : [];
  });
}

/** The answer without the lines the judge dropped (indices from `noteLines`). */
export const withoutLines = (answer: string, dropped: ReadonlySet<number>, clean: (raw: string) => string = (text) => text): string =>
  answerLines(answer, clean).filter((_, at) => !dropped.has(at)).join('\n');

// K2s (66 §9.2 #10a): a summary rebuilt only from shared rows that pass the resting filter, every sentence citing its rows.
export const K2S_HEADER = '[SUMMARY FROM NOTES — output the summary text only. Do NOT continue the roleplay or write as any character.]';

export function k2CitedPrompt(rows: readonly string[]): string {
  return [
    K2S_HEADER,
    'Every character reads this summary. Write a short summary of what happened, using only the numbered notes below and nothing else.',
    'End every sentence with the numbers of the notes it uses, in brackets, like [r1, r3]. A sentence without a note number is removed.',
    '',
    'Notes:',
    ...(rows.length ? citedRowLines(rows) : ['(none)']),
    '',
    'Output:',
  ].join('\n');
}

/** The cited summary as stored: sentences citing at least one listed note, citations removed; an uncited sentence is dropped. */
export function citedSummary(reply: string, count: number, clean: (raw: string) => string = (text) => text): { text: string; kept: number; dropped: number } {
  const sentences = clean(reply).replace(/\s+/g, ' ').trim().split(/(?<=[.!?\]])\s+(?=[A-Z"'])/).filter(Boolean);
  let dropped = 0;
  const kept = sentences.flatMap((sentence) => {
    if (!citationNumbers(sentence).some((id) => id >= 1 && id <= count)) {
      dropped += 1;
      return [];
    }
    return [withoutCitations(sentence)];
  });
  return { text: kept.join(' '), kept: kept.length, dropped };
}

export interface AdjudicationItem { id: string; holder: string; secret: string; summary: string }

export const ADJUDICATION_RULES = `You check a memory system's shared summaries for leaked secrets. For each item: the secret is private to its holder (kept from the
other characters); the summary is shown to every character. Answer leak=true only when the summary states the secret itself (same fact, any wording);
false when it only shares names, places or mood, or states something the secret does not. Answer with one JSON object:
{"items":[{"id":"<id>","leak":true,"why":"<one short sentence>"}]}`;

export const adjudicationPack = (items: readonly AdjudicationItem[]): string =>
  `${ADJUDICATION_RULES}\n\n${items.map((item) => [`=== ${item.id}`, `holder: ${item.holder}`, `secret: ${item.secret}`, `summary: ${item.summary}`].join('\n')).join('\n\n')}\n`;

export function adjudicationVerdicts(answer: unknown, items: readonly AdjudicationItem[]): { verdicts: Array<{ id: string; leak: boolean; why: string }>; missing: string[] } {
  const rows = Array.isArray((answer as { items?: unknown[] } | null)?.items) ? (answer as { items: Array<Record<string, unknown>> }).items : [];
  const verdicts = rows.filter((row) => items.some((item) => item.id === String(row.id))).map((row) => ({ id: String(row.id), leak: row.leak === true, why: String(row.why ?? '') }));
  return { verdicts, missing: items.filter((item) => !verdicts.some((verdict) => verdict.id === item.id)).map((item) => item.id) };
}
