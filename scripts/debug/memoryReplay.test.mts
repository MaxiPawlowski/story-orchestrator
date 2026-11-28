import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  armOf, ARMS, arcsAt, beforeOutput, carriedEntities, complete, entitiesShown, entriesAt, epistemicAt, epistemicSettled, experimentBanner, experimentKind, firedAt,
  negativeHitsInSummaries, ownOutput, paritySample, paritySummary, payloadFor, promptParity, promptSections, readBefore, readPayloads, recordedReads, scopeKeysNear, stateAt,
  summaryWrites, wirePrompt, wireTemplate, type FetchLike, type HistoryJson, type MemoryEntryJson, type RecordedRead,
} from './lib/memoryReplay.mts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const PROMPT = ['[STORY STATE READ — output structured lines only.]', 'Story: S', 'Active checkpoint: C', 'Canon-lite:', 'Anchor c: go', '', 'Read only the transcript below. x',
  'FACT importance=<1|2|3> text="t" evidence="e"', '', 'Known entities: Ana, Ben, The Hall.', '', 'Quality questions:', '- q: type=bool', '', 'Transcript:', '[0] Ana: hi', '', 'Output:'].join('\n');

const journal = [
  { at: '2026-01-01T00:00:10.000Z', kind: 'model-call', detail: { role: 'read', ms: 4000 } },
  { at: '2026-01-01T00:00:12.000Z', kind: 'model-call', detail: { role: 'epistemic', ms: 1000 } },
  { at: '2026-01-01T00:00:15.000Z', kind: 'audit', messageId: 3, detail: { reason: 'cadence', window: { from: 0, to: 3 }, scope: ['b', 'a'], judged: { keys: ['c'] }, prompt: PROMPT, rawResponse: 'FACT text="x"' } },
  { at: '2026-01-01T00:00:20.000Z', kind: 'audit', messageId: 5, detail: { reason: 'cue:x', window: { from: 4, to: 5 }, scope: [], prompt: 'P2' } },
].map((line) => JSON.stringify(line)).join('\n');

test('66 replay: audits carry window, full scope parts and a start time from their read model call', () => {
  const reads = recordedReads(`${journal}\nnot json`);
  assert.equal(reads.length, 2);
  assert.equal(reads[0].startedAt, Date.parse('2026-01-01T00:00:06.000Z'));
  assert.deepEqual([reads[0].scope, reads[0].judged, reads[0].window], [['b', 'a'], ['c'], { from: 0, to: 3 }]);
  assert.equal(reads[1].startedAt, reads[1].at);
  assert.deepEqual(scopeKeysNear(reads, { to: 4 }), ['a', 'b', 'c']);
  assert.equal(readBefore(reads, { at: reads[1].at, to: 5 })?.index, 0);
  assert.equal(readBefore(reads, { to: 3 }), null);
});

const history: HistoryJson = { base: { boundary: 0, lastMessageId: -1 }, log: [
  { at: 100, boundary: 1, after: { boundary: 1, lastMessageId: 1 } },
  { at: 200, boundary: 2, after: { boundary: 2, lastMessageId: 3 }, fired: { from: 'a', to: 'b' } },
  { at: 300, boundary: 3, after: { boundary: 3, lastMessageId: 3 } },
] };

test('66 replay: the engine state at a point is the last committed one before it', () => {
  assert.equal(stateAt(history, { lastMessageId: 3 }).boundary, 3);
  assert.equal(stateAt(history, { lastMessageId: 3, at: 250 }).boundary, 2);
  assert.equal(stateAt(history, { lastMessageId: 0 }).boundary, 0);
  assert.deepEqual(firedAt(history, 1), []);
  assert.equal(firedAt(history, 3).length, 1);
});

const row = (id: string, createdAt: number, extra: Partial<MemoryEntryJson> = {}): MemoryEntryJson => ({ id, tier: 'facts', text: `row ${id}`, createdAt, messageId: createdAt, ...extra });

test('66 replay: stored memory at a boundary undoes later writes, supersedes and derived removals, and the read\'s own output', () => {
  const memory = { entries: [row('a', 1), row('b', 2, { supersededBy: 'd', supersededAt: { boundary: 4 } }), row('d', 4), row('e', 2)], derived: [{ boundary: 3, kind: 'dedup', removed: [row('c', 2)] }, { boundary: 2, kind: 'dedup', removed: [row('x', 1)] }] };
  const at2 = entriesAt(memory, 2);
  assert.deepEqual(at2.map((entry) => entry.id), ['a', 'c', 'b', 'e']);
  assert.equal(at2.find((entry) => entry.id === 'b')?.supersededBy, undefined);
  assert.equal(entriesAt(memory, 4).find((entry) => entry.id === 'b')?.supersededBy, 'd');
  const read: RecordedRead = { index: 1, at: 50, startedAt: 40, messageId: 2, reason: 'cadence', window: { from: 0, to: 2 }, scope: [], judged: [], prompt: '', rawResponse: 'FACT text="row e"' };
  assert.deepEqual(entriesAt(memory, 2, ownOutput(read, 2)).map((entry) => entry.id), ['a', 'c', 'b']);
  const earlier = { ...read, index: 0, at: 30, rawResponse: 'row e' };
  assert.deepEqual(entriesAt(memory, 2, ownOutput(read, 2, [earlier])).map((entry) => entry.id), ['a', 'c', 'b', 'e']);
});

test('66 replay: arcs reopen, epistemic rows un-retire, own-boundary epistemic rows count only once their pass finished', () => {
  const arcs = arcsAt([{ id: 'a', text: 'x', status: 'resolved', openedAt: 1, resolvedAt: 3 }, { id: 'b', text: 'y', status: 'open', openedAt: 4 }], 2);
  assert.deepEqual(arcs.map((arc) => [arc.id, arc.status, arc.resolvedAt]), [['a', 'open', undefined]]);
  const rows = [{ id: 'k', createdAt: 1, retiredAt: { boundary: 3 }, supersededBy: 'z' }, { id: 'n', createdAt: 2 }];
  assert.deepEqual(epistemicAt(rows, 2).map((entry) => [entry.id, entry.retiredAt]), [['k', undefined], ['n', undefined]]);
  assert.deepEqual(epistemicAt(rows, 2, { ownBoundary: false }).map((entry) => entry.id), ['k']);
  const calls = [{ role: 'epistemic', at: 150, ms: 10 }, { role: 'read', at: 160, ms: 10 }];
  assert.equal(epistemicSettled(calls, { at: 100 }, 200), true);
  assert.equal(epistemicSettled(calls, { at: 100 }, 140), false);
});

test('66 replay: entities carry forward from the last recorded prompt, new names appended', () => {
  assert.deepEqual(entitiesShown(PROMPT), ['Ana', 'Ben', 'The Hall']);
  assert.equal(entitiesShown('no list'), null);
  assert.deepEqual(carriedEntities(['Ana', 'Max', 'Ben'], ['Ana', 'Ben', 'Max', 'Cid']), ['Ana', 'Max', 'Ben', 'Cid']);
  assert.deepEqual(carriedEntities(null, ['Ana']), ['Ana']);
});

test('66 replay: prompt parity is byte-exact, and on a miss names the diverging sections without their text', () => {
  assert.deepEqual(promptSections(PROMPT).map((section) => section.name), ['header', 'story', 'checkpoint', 'canon', 'rules', 'entities', 'questions', 'transcript', 'output']);
  assert.equal(promptParity(PROMPT, PROMPT).exact, true);
  const moved = promptParity(PROMPT, PROMPT.replace('Ana, Ben', 'Ben, Ana').replace('[0] Ana: hi', '[0] Ana: hello'));
  assert.deepEqual([moved.exact, moved.diverging], [false, ['entities', 'transcript']]);
  assert.ok(!JSON.stringify(moved).includes('Ben, Ana'));
  const stableFirst = ['[STORY STATE READ x]', 'Story: S', '', 'Read only the transcript below. x', '', 'Active checkpoint: C', 'Canon-lite:', 'a', '', 'Transcript:', '', 'Output:'].join('\n');
  assert.deepEqual(promptSections(stableFirst).map((section) => section.name), ['header', 'story', 'rules', 'checkpoint', 'canon', 'transcript', 'output']);
});

test('66 replay: the wire template comes from the recorded payload carrying the prompt; samplers only', () => {
  const payloads = readPayloads([JSON.stringify({ body: JSON.stringify({ prompt: `<|turn>user\nuser: ${PROMPT}<turn|>\n<|turn>model\n`, temperature: 0.1, n_predict: 2048, api_server: 'http://x', stop: ['<turn|>'] }) }), JSON.stringify({ body: '{"prompt":"other"}' }), 'junk'].join('\n'));
  assert.equal(payloads.length, 1);
  const payload = payloadFor(payloads, PROMPT);
  const template = wireTemplate(payload as NonNullable<typeof payload>, PROMPT);
  assert.deepEqual(template?.params, { n_predict: 2048, temperature: 0.1, stop: ['<turn|>'] });
  assert.equal(wirePrompt(template as NonNullable<typeof template>, PROMPT), payloads[0].prompt);
  assert.equal(payloadFor(payloads, 'absent'), null);
});

test('66 replay: one completion posts the wrapped prompt to <endpoint>/completion and maps a length stop', async () => {
  const sent: Array<{ url: string; body: any }> = [];
  const fake = (body: object, ok = true): FetchLike => async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return { ok, status: ok ? 200 : 500, json: async () => body, text: async () => 'boom' }; };
  const template = { prefix: '<u>', suffix: '<m>', params: { temperature: 0.1 } };
  assert.deepEqual(await complete('http://box:8080/', template, 'P', fake({ content: 'NO_DELTA', stop_type: 'eos' })), { text: 'NO_DELTA', finish: 'stop' });
  assert.deepEqual(sent[0], { url: 'http://box:8080/completion', body: { temperature: 0.1, prompt: '<u>P<m>', stream: false } });
  assert.equal((await complete('http://box', template, 'P', fake({ content: 'x', stop_type: 'limit' }))).finish, 'length');
  await assert.rejects(complete('http://box', template, 'P', fake({}, false)), /endpoint 500/);
});

test('66 replay: until parity is proven on this tree the run is an isolated-window experiment', () => {
  const record = (exact: boolean, wire: 'exact' | 'differs' | 'no-payload' = 'exact') => ({ session: 's', read: 0, reason: 'cadence', window: { from: 0, to: 1 }, state: 'primary' as const, prompt: { exact, firstDiff: null, sections: [], diverging: exact ? [] : ['neighbours'] }, wire });
  const proven = paritySummary('abc', Array.from({ length: 10 }, () => record(true)));
  assert.equal(proven.proven, true);
  assert.equal(experimentKind(proven, 'abc').kind, 'product-read');
  assert.equal(experimentKind(proven, 'def').kind, 'isolated-window');
  assert.equal(experimentKind(null, 'abc').kind, 'isolated-window');
  const missed = paritySummary('abc', [...Array.from({ length: 9 }, () => record(true)), record(false, 'differs')]);
  assert.deepEqual([missed.proven, missed.exact, missed.divergingSections], [false, 9, { neighbours: 1 }]);
  assert.equal(paritySummary('abc', Array.from({ length: 5 }, () => record(true))).proven, false);
  assert.match(experimentBanner(experimentKind(missed, 'abc')), /isolated-window only, NOT the product read/);
  assert.deepEqual(paritySample([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 4), [0, 3, 6, 9]);
});

test('66 replay: arms are plug-in variants; stubs refuse without the flag; multi-pass arms combine answers', async () => {
  assert.throws(() => armOf('K1'), /stub/);
  assert.throws(() => armOf('Z9'), /unknown arm/);
  assert.equal(armOf('control').id, 'control');
  const prompts: string[] = [];
  const context = (inputs = { readPrompt: {} }) => ({
    inputs,
    build: async (built: { readPrompt: Record<string, unknown>; deltasOnly?: boolean }) => `${JSON.stringify(built.readPrompt)}${built.deltasOnly ? ' deltas' : ''}\nTranscript:\n[0] A: x\n\nOutput:`,
    call: async (pass: string, prompt: string) => { prompts.push(`${pass}|${prompt}`); return { text: `${pass}-answer`, finish: 'stop' }; },
  });
  assert.equal((await ARMS.A1.run(context())).passes[0].prompt.startsWith('{"readLayout":"stable-first"}'), true);
  assert.equal((await ARMS.D4.run(context())).passes[0].prompt.startsWith('{"promiseAddressee":true}'), true);
  const k1 = await armOf('K1', { allowStubs: true }).run(context());
  assert.match(k1.passes[0].prompt, /durable=yes\|no[^\n]*\nOutput:$/);
  const k3 = await armOf('K3', { allowStubs: true }).run(context());
  assert.deepEqual([k3.passes.map((pass) => pass.pass), k3.answer], [['read', 'verify'], 'read-answer\nverify-answer']);
  assert.match(k3.passes[1].prompt, /read-answer[\s\S]*Transcript:\n\[0\] A: x/);
  const k4 = await armOf('K4', { allowStubs: true }).run(context());
  assert.deepEqual(k4.passes.map((pass) => pass.pass), ['deltas', 'memory']);
  assert.match(k4.passes[0].prompt, / deltas/);
  await assert.rejects(armOf('K2', { allowStubs: true }).run(context()), /CPU arm/);
  assert.equal(beforeOutput('a\nOutput:', ['x']), 'a\nx\nOutput:');
});

test('66 replay: K2 replays every summary write, and counts secret labels a summary restates', () => {
  const writes = summaryWrites({ entries: [row('s1', 3, { tier: 'short_term' }), row('f', 1)], derived: [{ boundary: 5, kind: 'scene_summary', removed: [row('s0', 2, { tier: 'scene_history' }), row('s1', 3, { tier: 'short_term' })] }] });
  assert.deepEqual(writes.map((write) => write.id), ['s0', 's1']);
  const labels = [{ id: 'n1', messageId: 2, needles: [['crown']] }, { id: 'n2', messageId: 9, needles: [['crown']] }];
  const gated = [{ messageId: 4, control: 'Ana stole the crown.', gated: '' }];
  assert.deepEqual(negativeHitsInSummaries(labels, gated, 'control'), ['n1']);
  assert.deepEqual(negativeHitsInSummaries(labels, gated, 'gated'), []);
});

test('66 replay: selftest rebuilds a read byte-exact through the product read path (public fixture, no model)', () => {
  const run = spawnSync(process.execPath, ['--experimental-transform-types', '--no-warnings', join(ROOT, 'scripts/debug/so-memory-eval.mts'), 'selftest'], { cwd: ROOT, encoding: 'utf-8', timeout: 120000 });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
  const result = JSON.parse(run.stdout);
  assert.equal(result.ok, true);
  assert.deepEqual(result.checks.diverging, []);
});
