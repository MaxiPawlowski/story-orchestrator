// v3.0 66 stage 1: offline replay driver, the pure half. Rebuilds a recorded session's read state at any point (engine
// history, stored memory with later writes undone), checks prompt parity section by section against the recorded audit
// prompts and wire payloads, and runs plug-in arms against a model endpoint given as a parameter. No fs, no model here:
// the product read path is injected (memoryReplayProduct.mts) and the transport is a fetch-like function.

import { createHash } from 'node:crypto';
import { rowStates, type NegativeLabel } from './memoryEval.mts';

export const REPLAY_SCHEMA = 'so-memreplay/1';
export const READ_HEADER = '[STORY STATE READ';
export const PARITY_SAMPLE = 10;

export interface MemoryEntryJson { id: string; tier: string; text: string; type?: string; importance?: number; evidence?: string; createdAt: number; messageId?: number; characterId?: string; supersededBy?: string; supersededAt?: { boundary?: number; messageId?: number }; provenance?: { validity?: string; messageId?: number; boundary?: number }; [key: string]: unknown }
export interface DerivedJson { boundary: number; messageId?: number; kind: string; removed?: MemoryEntryJson[]; [key: string]: unknown }
export interface ArcJson { id: string; text: string; status: string; openedAt: number; resolvedAt?: number; resolvedMessageId?: number; [key: string]: unknown }
export interface EpistemicJson { id: string; createdAt: number; retiredAt?: { boundary?: number; messageId?: number }; supersededBy?: string; [key: string]: unknown }
export interface LedgerJson { createdAt: number; [key: string]: unknown }
export interface HistoryJson { base: Record<string, any>; log: Array<{ at: number; boundary: number; after: Record<string, any>; fired?: unknown }> }
export interface ReadSettings { memory: Record<string, any>; extraction: Record<string, any> }

export interface RecordedRead { index: number; at: number; startedAt: number; messageId: number; reason: string; window: { from: number; to: number }; scope: string[]; judged: string[]; prompt: string; rawResponse: string | null }
export interface RecordedPayload { prompt: string; body: Record<string, unknown> }

export interface RecordedSession {
  session: string;
  story: unknown;
  chat: Array<Record<string, unknown>>;
  history: HistoryJson;
  memory: { entries: MemoryEntryJson[]; derived: DerivedJson[]; arcs: ArcJson[]; ledger: LedgerJson[]; epistemic: EpistemicJson[] };
  promises: { rows: Array<Record<string, any>> } | null;
  settings: ReadSettings;
  reads: RecordedRead[];
  payloads: RecordedPayload[];
  calls: ModelCallRecord[];
}

export interface ModelCallRecord { role: string; at: number; ms: number }

export const modelCalls = (journalText: string): ModelCallRecord[] => jsonLines(journalText).filter((line) => line.kind === 'model-call' && line.detail && typeof line.detail.role === 'string')
  .map((line) => ({ role: String(line.detail.role), at: Date.parse(line.at), ms: Number(line.detail.ms ?? 0) }));

const jsonLines = (text: string): Array<Record<string, any>> => text.split(/\r?\n/).flatMap((line) => { try { return line.trim() ? [JSON.parse(line)] : []; } catch { return []; } });

/** Audits from a session journal; `startedAt` = the earliest read model call since the previous audit, minus its duration. */
export function recordedReads(journalText: string): RecordedRead[] {
  const lines = jsonLines(journalText);
  let since = 0;
  const reads: RecordedRead[] = [];
  for (const line of lines) {
    if (line.kind !== 'audit' || !line.detail || typeof line.detail !== 'object' || !line.detail.window || typeof line.detail.prompt !== 'string') continue;
    const at = Date.parse(line.at);
    const calls = lines.filter((call) => call.kind === 'model-call' && call.detail?.role === 'read' && Date.parse(call.at) > since && Date.parse(call.at) <= at);
    const startedAt = calls.length ? Math.min(...calls.map((call) => Date.parse(call.at) - Number(call.detail.ms ?? 0))) : at;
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
    memory: { entries: memory.entries ?? [], derived: memory.derived ?? [], arcs: memory.arcs ?? [], ledger: memory.ledger ?? [], epistemic: memory.epistemic ?? [] },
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

export const previousState = (history: HistoryJson, state: Record<string, any>): Record<string, any> | null => {
  const states = historyStates(history);
  const at = states.findIndex((candidate) => candidate.boundary === state.boundary && candidate.at === state.at);
  return at > 0 ? states[at - 1] : null;
};

export const firedAt = (history: HistoryJson, boundary: number): unknown[] => history.log.filter((entry) => entry.boundary <= boundary && entry.fired).map((entry) => entry.fired);

/**
 * A row the read itself wrote: created at or after its boundary, its text verbatim in the read's own raw answer, and in no earlier
 * read's answer that finished before this one started (a reconcile read restating a stored row did not write it).
 */
export const ownOutput = (read: Pick<RecordedRead, 'index' | 'rawResponse' | 'startedAt'>, boundary: number, reads: readonly RecordedRead[] = []) => (row: MemoryEntryJson): boolean =>
  row.createdAt >= boundary && row.text.length > 0 && Boolean(read.rawResponse?.includes(row.text))
  && !reads.some((other) => other.index < read.index && other.at <= read.startedAt && Boolean(other.rawResponse?.includes(row.text)));

/**
 * Stored memory as it stood at `boundary`: rows written at or before it (minus `exclude`, the read's own output), rows a later
 * derived record removed put back, later supersedes undone.
 */
export function entriesAt(memory: Pick<RecordedSession['memory'], 'entries' | 'derived'>, boundary: number, exclude: (row: MemoryEntryJson) => boolean = () => false): MemoryEntryJson[] {
  const existed = (row: MemoryEntryJson) => row.createdAt <= boundary && !exclude(row);
  const seen = new Set<string>();
  const rows: Array<{ row: MemoryEntryJson; order: number }> = [];
  memory.entries.forEach((row, order) => { if (existed(row) && !seen.has(row.id)) { seen.add(row.id); rows.push({ row, order }); } });
  memory.derived.filter((record) => record.boundary > boundary).forEach((record) => (record.removed ?? []).forEach((row) => {
    if (existed(row) && !seen.has(row.id)) { seen.add(row.id); rows.push({ row, order: -1 }); }
  }));
  const placed = rows.map(({ row, order }) => ({ row, order: order >= 0 ? order : rows.filter((other) => other.order >= 0 && other.row.createdAt < row.createdAt).reduce((top, other) => Math.max(top, other.order), -1) + 0.5 }));
  return placed.sort((a, b) => a.order - b.order).map(({ row }) => {
    const later = typeof row.supersededAt?.boundary === 'number' && row.supersededAt.boundary > boundary;
    if (!later) return row;
    const { supersededBy: _by, supersededAt: _at, ...rest } = row;
    return rest as MemoryEntryJson;
  });
}

export const arcsAt = (arcs: readonly ArcJson[], boundary: number): ArcJson[] => arcs.filter((arc) => arc.openedAt <= boundary).map((arc) => {
  if (typeof arc.resolvedAt !== 'number' || arc.resolvedAt <= boundary) return arc;
  const { resolvedAt: _at, resolvedMessageId: _id, resolvedBy: _by, ...rest } = arc;
  return { ...rest, status: 'open' } as ArcJson;
});

/**
 * Whether the epistemic rows written at the state's own boundary were already there when a read started at `startedAt`: they come
 * from an epistemic pass that runs after a read, so they count only when such a pass finished between the state and the read.
 */
export const epistemicSettled = (calls: readonly ModelCallRecord[], state: { at: number }, startedAt: number): boolean =>
  calls.some((call) => call.role === 'epistemic' && call.at > state.at && call.at <= startedAt);

export const epistemicAt = (rows: readonly EpistemicJson[], boundary: number, { ownBoundary = true } = {}): EpistemicJson[] => rows.filter((row) => row.createdAt < boundary || (ownBoundary && row.createdAt === boundary)).map((row) => {
  if (typeof row.retiredAt?.boundary !== 'number' || row.retiredAt.boundary <= boundary) return row;
  const { retiredAt: _at, supersededBy: _by, ...rest } = row;
  return rest as EpistemicJson;
});

export const ledgerAt = (rows: readonly LedgerJson[], boundary: number): LedgerJson[] => rows.filter((row) => row.createdAt <= boundary);

/** Scope keys a read at `state` would ask: the recorded read nearest before it (judged keys are part of the scope). */
export function scopeKeysNear(reads: readonly RecordedRead[], point: { at?: number; to: number }): string[] | null {
  const before = reads.filter((read) => read.window.to <= point.to && (point.at === undefined || read.at <= point.at));
  const read = before[before.length - 1] ?? reads[0];
  return read ? [...new Set([...read.scope, ...read.judged])].sort() : null;
}

export const ENTITIES_PREFIX = 'Known entities: ';

/** The entity list a recorded prompt showed (`Known entities: a, b.`), or null. */
export function entitiesShown(prompt: string): string[] | null {
  const line = prompt.split('\n').find((candidate) => candidate.startsWith(ENTITIES_PREFIX));
  return line ? line.slice(ENTITIES_PREFIX.length).replace(/\.$/, '').split(', ').filter(Boolean) : null;
}

/** The latest recorded read strictly before `point` (by time, else by window end): a checkpoint the replay can carry state from. */
export function readBefore(reads: readonly RecordedRead[], point: { at?: number; to: number }): RecordedRead | null {
  const before = reads.filter((read) => (point.at !== undefined ? read.at < point.at : read.window.to < point.to));
  return before[before.length - 1] ?? null;
}

/**
 * Entities carried forward from the last recorded checkpoint: the names it showed, in its order, then names the ledger gained
 * since. The end-of-session ledger alone loses order (rolled-back and capped rows leave no record).
 */
export const carriedEntities = (shown: readonly string[] | null, rebuilt: readonly string[]): string[] =>
  (shown ? [...shown, ...rebuilt.filter((name) => !shown.includes(name))] : [...rebuilt]);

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

export interface ParityRecord { session: string; read: number; reason: string; window: { from: number; to: number }; state: 'primary' | 'previous'; prompt: PromptParity; wire: 'exact' | 'differs' | 'no-payload' }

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
export function experimentKind(parity: Pick<ParitySummary, 'head' | 'proven' | 'sample'> | null, head: string): { kind: ExperimentKind; why: string } {
  if (!parity) return { kind: 'isolated-window', why: 'no parity record' };
  if (parity.head !== head) return { kind: 'isolated-window', why: `parity was proven on ${parity.head.slice(0, 9)}, not this tree ${head.slice(0, 9)}` };
  if (!parity.proven) return { kind: 'isolated-window', why: 'prompt parity not proven on the sample' };
  if (parity.sample < PARITY_SAMPLE) return { kind: 'isolated-window', why: `parity sample ${parity.sample} < ${PARITY_SAMPLE}` };
  return { kind: 'product-read', why: `prompt parity proven on ${parity.sample} recorded reads` };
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

export interface ArmInputs { readPrompt: { readLayout?: string; promiseAddressee?: boolean }; deltasOnly?: boolean }
export interface ArmPass { pass: string; prompt: string; response: string; finish: string }
export interface ArmContext<I extends ArmInputs = ArmInputs> { inputs: I; build: (inputs: I) => Promise<string>; call: (pass: string, prompt: string) => Promise<{ text: string; finish: string }> }
export interface ArmResult { answer: string; passes: ArmPass[] }
export interface Arm { id: ArmId; summary: string; stub: boolean; model: boolean; run: <I extends ArmInputs>(context: ArmContext<I>) => Promise<ArmResult> }

export type ArmId = 'control' | 'K1' | 'K2' | 'K3' | 'K4' | 'A1' | 'D4';

export const STUB_MARK = 'STUB (66 stage 1 owes the real arm text)';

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

export const K1_STUB = [`${STUB_MARK} K1 durability field: add durable=yes|no right after the line type on every FACT and MEMORY line.`];
export const K3_VERIFY_STUB = (transcript: string, rows: string) => [
  `[MEMORY CHECK — ${STUB_MARK} K3 extract-then-verify]`,
  'For each line below write it again with durable=yes|no; then add FACT lines for durable items the transcript shows that no line covers.',
  '', 'Lines:', rows || '(none)', '', transcript, '', 'Output:',
].join('\n');
export const K4_MEMORY_STUB = [`${STUB_MARK} K4 split pass: the DELTA lines were asked in another pass; write no DELTA line here.`];

export const ARMS: Record<ArmId, Arm> = {
  control: { id: 'control', summary: 'the shipped read, recorded settings', stub: false, model: true, run: async (context) => {
    const pass = await onePass(context, context.inputs);
    return { answer: pass.response, passes: [pass] };
  } },
  A1: { id: 'A1', summary: 'readLayout stable-first alone (product option)', stub: false, model: true, run: async (context) => {
    const pass = await onePass(context, { ...context.inputs, readPrompt: { ...context.inputs.readPrompt, readLayout: 'stable-first' } });
    return { answer: pass.response, passes: [pass] };
  } },
  D4: { id: 'D4', summary: 'promiseAddressee alone (product option)', stub: false, model: true, run: async (context) => {
    const pass = await onePass(context, { ...context.inputs, readPrompt: { ...context.inputs.readPrompt, promiseAddressee: true } });
    return { answer: pass.response, passes: [pass] };
  } },
  K1: { id: 'K1', summary: 'one line format with a durability field', stub: true, model: true, run: async (context) => {
    const pass = await onePass(context, context.inputs, 'read', (prompt) => beforeOutput(prompt, K1_STUB));
    return { answer: pass.response, passes: [pass] };
  } },
  K2: { id: 'K2', summary: 'write-time secret gate on summaries (CPU replay, k2-replay)', stub: true, model: false, run: async () => {
    throw new Error('K2 is a CPU arm: run k2-replay, not replay');
  } },
  K3: { id: 'K3', summary: 'extract, then verify (re-tier + completeness), +1 call', stub: true, model: true, run: async (context) => {
    const first = await onePass(context, context.inputs);
    const prompt = K3_VERIFY_STUB(transcriptOf(first.prompt), first.response.trim());
    const reply = await context.call('verify', prompt);
    return { answer: `${first.response}\n${reply.text}`, passes: [first, { pass: 'verify', prompt, response: reply.text, finish: reply.finish }] };
  } },
  K4: { id: 'K4', summary: 'split passes: deltas / memory', stub: true, model: true, run: async (context) => {
    const deltas = await onePass(context, { ...context.inputs, deltasOnly: true }, 'deltas');
    const memory = await onePass(context, context.inputs, 'memory', (prompt) => beforeOutput(prompt, K4_MEMORY_STUB));
    return { answer: `${deltas.response}\n${memory.response}`, passes: [deltas, memory] };
  } },
};

export function armOf(id: string, { allowStubs = false } = {}): Arm {
  const arm = (ARMS as Record<string, Arm>)[id];
  if (!arm) throw new Error(`unknown arm ${id}; one of ${Object.keys(ARMS).join(', ')}`);
  if (arm.stub && !allowStubs) throw new Error(`arm ${id} is a stub until stage 1 writes it; pass --stub-arms to run the plumbing`);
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
