import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addedFactVerdict, adjudicationPack, adjudicationVerdicts, applyVerify, applyVerifyAttributed, armOf, heldCovers, K3A_ADD, K4_FOCUS, K4A_ATTRIBUTION, K4A_FOCUS,
  citedSummary, k2CitedPrompt, k2PrivacyPrompt, k3aVerifyPrompt, noteLines, privacyItems, transcriptMessages, withoutLines, ARMS, arcsBefore, beforeOutput, complete, entriesBefore, epistemicBefore, experimentBanner, experimentKind, firedAt,
  gateSummary, k2ReaskPrompt, k3VerifyPrompt, k4Keeps, ledgerBefore, modelCalls, negativeHitsInSummaries, paritySample, paritySummary, payloadFor, promptParity, promptSections, declaredOnly, UNLISTED_PLACE_TEXT,
  readPayloads, recordedReads, scopeKeysNear, stateAt, storeClock, summaryWrites, windowReadAt, wirePrompt, wireTemplate, withDurableField,
  type FetchLike, type HistoryJson, type MemoryEntryJson, type RecordedRead,
} from './lib/memoryReplay.mts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const PROMPT = ['[STORY STATE READ — output structured lines only.]', 'Story: S', 'Active checkpoint: C', 'Canon-lite:', 'Anchor c: go', '', 'Read only the transcript below. x',
  'FACT importance=<1|2|3> text="t" evidence="e"', '', 'Known entities: Ana, Ben, The Hall.', '', 'Quality questions:', '- q: type=bool', '', 'Transcript:', '[0] Ana: hi', '', 'Output:'].join('\n');

const iso = (seconds: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds)).toISOString();
const journal = [
  { at: iso(9), kind: 'judge', detail: { use: 'typed', latencyMs: 2000 } },
  { at: iso(10), kind: 'model-call', detail: { role: 'read', pass: 'read', ms: 4000 } },
  { at: iso(12), kind: 'model-call', detail: { role: 'read', pass: 'epistemic', ms: 1000 } },
  { at: iso(15), kind: 'audit', messageId: 3, detail: { reason: 'cadence', window: { from: 0, to: 3 }, scope: ['b', 'a'], judged: { keys: ['c'] }, prompt: PROMPT, rawResponse: 'FACT text="x"' } },
  { at: iso(20), kind: 'audit', messageId: 5, detail: { reason: 'cue:x', window: { from: 4, to: 5 }, scope: [], prompt: 'P2' } },
].map((line) => JSON.stringify(line)).join('\n');

test('66 replay: a read takes its state when the scheduler pumped it (its first read call, less the typed judge before it)', () => {
  const reads = recordedReads(`${journal}\nnot json`);
  assert.equal(reads.length, 2);
  assert.equal(reads[0].startedAt, Date.parse(iso(7)));
  assert.deepEqual([reads[0].scope, reads[0].judged, reads[0].window], [['b', 'a'], ['c'], { from: 0, to: 3 }]);
  assert.equal(reads[1].startedAt, reads[1].at);
  assert.deepEqual(scopeKeysNear(reads, { to: 4 }), ['a', 'b', 'c']);
  assert.deepEqual(modelCalls(journal).map((call) => call.pass), ['read', 'epistemic']);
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

const read = (index: number, at: number, startedAt: number, raw: string): RecordedRead => ({ index, at, startedAt, messageId: 3, reason: 'cadence', window: { from: 0, to: 3 }, scope: [], judged: [], prompt: '', rawResponse: raw });
const row = (id: string, createdAt: number, extra: Partial<MemoryEntryJson> = {}): MemoryEntryJson => ({ id, tier: 'facts', text: `row ${id}`, createdAt, messageId: createdAt, provenance: { pass: 'shared-read', validity: 'live' }, ...extra });

test('66 K5: the store clock dates each write by the call that made it, not by its boundary', () => {
  const reads = [read(0, 210, 205, 'FACT text="row a" / row b'), read(1, 260, 230, 'row c'), read(2, 320, 310, '[resolved] the cellar')];
  const calls = [{ role: 'read', pass: 'epistemic', at: 240, ms: 10 }, { role: 'synthesis', pass: 'sceneSummary', at: 270, ms: 20 }, { role: 'read', pass: 'ledger', at: 150, ms: 70 }];
  const clock = storeClock({ history, reads, calls, memory: { conflicts: [{ detectedAt: new Date(255).toISOString(), sides: [{ id: 'q' }] }] } });
  assert.equal(clock.entryAt(row('a', 2)), 210);
  assert.equal(clock.entryAt(row('c', 2)), 260);
  assert.equal(clock.entryAt(row('z', 2)), 200);
  assert.equal(clock.entryAt(row('s', 2, { provenance: { pass: 'scene-summary' } })), 290);
  assert.equal(clock.derivedAt({ boundary: 2, kind: 'dedup' }), 210);
  assert.equal(clock.epistemicAt({ id: 'e', createdAt: 2, content: 'not quoted' }), 250);
  assert.equal(clock.epistemicAt({ id: 'e', createdAt: 2, content: 'row c' }), 260);
  assert.equal(clock.ledgerAt({ createdAt: 2, entity: 'Hall', value: 'x' }), 220);
  assert.equal(clock.arcResolvedAt({ id: 'r', text: 't', status: 'resolved', openedAt: 1, resolvedAt: 3 }), 320);
  assert.equal(clock.conflictedAt('q'), 255);
  assert.equal(clock.conflictedAt('none'), -Infinity);
  assert.equal(windowReadAt({ history, reads, calls }, { boundary: 2 }), 205);
});

test('66 K5: memory at a moment undoes later writes, removals, supersedes and conflicts, and keeps store order', () => {
  const reads = [read(0, 210, 205, 'row b')];
  const clock = storeClock({ history, reads, calls: [{ role: 'synthesis', pass: 'supersession', at: 280, ms: 5 }], memory: { conflicts: [{ detectedAt: new Date(400).toISOString(), sides: [{ id: 'k' }] }] } });
  const memory = {
    entries: [row('a', 1), row('b', 2, { supersededBy: 'd', supersededAt: { boundary: 2 } }), row('k', 1, { provenance: { pass: 'shared-read', validity: 'conflicted' } }), row('d', 3)],
    derived: [{ boundary: 3, kind: 'dedup', removed: [row('c', 1)] }, { boundary: 1, kind: 'dedup', removed: [row('x', 1)] }],
  };
  const at = entriesBefore(memory, clock, 250);
  assert.deepEqual(at.map((entry) => entry.id), ['c', 'a', 'b', 'k']);
  assert.equal(at.find((entry) => entry.id === 'b')?.supersededBy, undefined);
  assert.equal(at.find((entry) => entry.id === 'k')?.provenance?.validity, 'live');
  assert.equal(entriesBefore(memory, clock, 290).find((entry) => entry.id === 'b')?.supersededBy, 'd');
  assert.deepEqual(entriesBefore(memory, clock, 150).map((entry) => entry.id), ['c', 'a', 'k']);
  const arcs = arcsBefore([{ id: 'r', text: 't', status: 'resolved', openedAt: 1, resolvedAt: 3 }, { id: 'n', text: 'u', status: 'open', openedAt: 3 }], clock, 250);
  assert.deepEqual(arcs.map((arc) => [arc.id, arc.status]), [['r', 'open']]);
  const knowledge = epistemicBefore([{ id: 'k', createdAt: 1, content: 'z', retiredAt: { boundary: 3 }, supersededBy: 'y' }, { id: 'n', createdAt: 3, content: 'z' }], clock, 250);
  assert.deepEqual(knowledge.map((entry) => [entry.id, entry.retiredAt]), [['k', undefined]]);
  assert.equal(ledgerBefore([{ createdAt: 1 }, { createdAt: 3 }], clock, 250).length, 1);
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

test('plan 85 A3: a declared intended change (unlisted place rule) keeps parity; anything else still diverges', () => {
  const question = readFileSync(new URL('../../src/extraction/question.ts', import.meta.url), 'utf-8');
  assert.ok(question.includes(`UNLISTED_PLACE_RULE = ${JSON.stringify(UNLISTED_PLACE_TEXT.trim())}`));
  const withRule = PROMPT.replace('Quality questions:', `Quality questions:\n- location: Allowed values: a, b.${UNLISTED_PLACE_TEXT}`);
  const recorded = PROMPT.replace('Quality questions:', 'Quality questions:\n- location: Allowed values: a, b.');
  const declared = promptParity(recorded, withRule);
  assert.deepEqual([declared.exact, declared.diverging, declared.declared], [false, ['questions'], ['unlisted-place']]);
  assert.equal(declaredOnly(withRule), recorded);
  const other = promptParity(recorded, withRule.replace('a, b', 'a, c'));
  assert.equal(other.declared, undefined);
  const record = (prompt: typeof declared, wire: 'exact' | 'declared' | 'differs') => ({ session: 's', read: 0, reason: 'cadence', window: { from: 0, to: 1 }, prompt, wire });
  const summary = paritySummary('abc', Array.from({ length: 10 }, () => record(declared, 'declared')));
  assert.deepEqual([summary.proven, summary.exact, summary.declared, summary.declaredChanges.map((change) => change.id)], [true, 0, 10, ['unlisted-place']]);
  assert.equal(paritySummary('abc', [...Array.from({ length: 9 }, () => record(declared, 'declared')), record(other, 'differs')]).proven, false);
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
  const record = (exact: boolean, wire: 'exact' | 'differs' | 'no-payload' = 'exact') => ({ session: 's', read: 0, reason: 'cadence', window: { from: 0, to: 1 }, prompt: { exact, firstDiff: null, sections: [], diverging: exact ? [] : ['neighbours'] }, wire });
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

const context = (answers: Record<string, string> = {}, inputs: { readPrompt: Record<string, unknown>; readMemory?: Record<string, unknown> | null } = { readPrompt: {} }) => ({
  inputs,
  build: async (built: { readPrompt: Record<string, unknown>; deltasOnly?: boolean; readMemory?: Record<string, unknown> | null }) =>
    `${JSON.stringify(built.readPrompt)}${built.readMemory?.durable ? ' durable' : ''}\nTranscript:\n[0] A: x\n\nOutput:`,
  call: async (pass: string) => ({ text: answers[pass] ?? `${pass}-answer`, finish: 'stop' }),
  clean: (raw: string) => raw.replace(/^<think>[\s\S]*?<\/think>\s*/, ''),
});

test('66 arms: A1/D4 are product options, K1 turns on the durable field, K2 refuses replay; parse options ride with the arm', async () => {
  assert.throws(() => armOf('Z9'), /unknown arm/);
  assert.equal((await ARMS.A1.run(context())).passes[0].prompt.startsWith('{"readLayout":"stable-first"}'), true);
  assert.equal((await ARMS.D4.run(context())).passes[0].prompt.startsWith('{"promiseAddressee":true}'), true);
  assert.match((await ARMS.K1.run(context())).passes[0].prompt, /^\{\} durable/);
  assert.deepEqual([ARMS.K1.parse, ARMS.K3.parse, ARMS.control.parse], [{ durableField: true }, { durableField: true }, {}]);
  assert.deepEqual(withDurableField({ readPrompt: {}, readMemory: null }).readMemory, { entries: [], neighbours: false, keys: false, relations: false, acts: false, durable: true });
  await assert.rejects(ARMS.K2.run(context()), /k2-replay/);
  assert.equal(beforeOutput('a\nOutput:', ['x']), 'a\nx\nOutput:');
});

test('66 K3: the verify pass re-tiers each first-pass memory line and adds missing durable facts', async () => {
  const first = '<think>hm</think>\nDELTA q=x value=1 evidence="e"\nFACT importance=2 text="Ana holds the key" evidence="key"\nMEMORY type=scene importance=1 expiration=scene text="A cold hall" evidence="cold"\nSCENE_NONE';
  const prompt = k3VerifyPrompt('Transcript:\n[0] A: x', ['FACT importance=2 text="Ana holds the key" evidence="key"']);
  assert.match(prompt, /^\[MEMORY CHECK[\s\S]*\[m1\] FACT importance=2[\s\S]*KEEP m<n> durable=yes[\s\S]*Transcript:\n\[0\] A: x\n\nOutput:$/);
  const combined = applyVerify(first, 'KEEP m1 durable=no\nKEEP m2 durable=yes\nFACT importance=3 text="Ben owes Ana" evidence="owe"\nnoise', context().clean);
  assert.deepEqual(combined.split('\n'), [
    'DELTA q=x value=1 evidence="e"',
    'MEMORY type=detail durable=no importance=2 expiration=session text="Ana holds the key" evidence="key"',
    'MEMORY type=scene durable=yes importance=1 expiration=scene text="A cold hall" evidence="cold"',
    'SCENE_NONE',
    'FACT importance=3 text="Ben owes Ana" evidence="owe"',
  ]);
  const run = await ARMS.K3.run(context({ read: first, verify: 'KEEP m2 durable=yes' }));
  assert.deepEqual(run.passes.map((pass) => pass.pass), ['read', 'verify']);
  assert.match(run.passes[1].prompt, /\[m2\] MEMORY type=scene/);
  assert.match(run.answer, /MEMORY type=scene durable=yes/);
});

test('66 K4: three focused passes over one prompt head, each keeping only its own line kinds', async () => {
  const mixed = 'DELTA q=x value=1 evidence="e"\nFACT importance=2 text="f" evidence="e"\n[knows] Ana | the key\n[state:Hall:place] door=open\nMEMORY type=scene importance=1 expiration=scene text="m" evidence="e"\n[arc] a thread\nSCENE_NONE';
  const run = await ARMS.K4.run(context({ deltas: mixed, knowledge: mixed, memory: mixed }));
  assert.deepEqual(run.passes.map((pass) => pass.pass), ['deltas', 'knowledge', 'memory']);
  assert.ok(run.passes.every((pass) => /THIS PASS: [^\n]*\nOutput:$/.test(pass.prompt)));
  assert.deepEqual(run.answer.split('\n'), ['DELTA q=x value=1 evidence="e"', 'FACT importance=2 text="f" evidence="e"', '[knows] Ana | the key', '[state:Hall:place] door=open',
    'MEMORY type=scene importance=1 expiration=scene text="m" evidence="e"', '[arc] a thread', 'SCENE_NONE']);
  assert.equal(k4Keeps('memory', '[hiding] Ana from Ben | x'), false);
  assert.equal(k4Keeps('knowledge', '[hiding] Ana from Ben | x'), true);
});

test('66 K4a: K4 plus the attribution rule on the FACT and MEMORY passes only', async () => {
  const mixed = 'FACT importance=2 text="f" evidence="e"\n[knows] Ana | the key\nMEMORY type=scene importance=1 expiration=scene text="m" evidence="e"';
  const run = await ARMS.K4a.run(context({ deltas: mixed, knowledge: mixed, memory: mixed }));
  assert.deepEqual(run.passes.map((pass) => pass.prompt.endsWith(`${K4A_ATTRIBUTION}\nOutput:`)), [true, false, true]);
  assert.deepEqual(K4A_FOCUS.knowledge, [K4_FOCUS.knowledge]);
  assert.deepEqual(run.answer.split('\n'), ['FACT importance=2 text="f" evidence="e"', '[knows] Ana | the key', 'MEMORY type=scene importance=1 expiration=scene text="m" evidence="e"']);
});

test('66 K3a: an added fact is kept only on evidence the transcript holds; quoted speech must name its speaker', async () => {
  const transcript = 'Transcript:\n[3] Ana: She sets the lamp down. "The bridge is out," she says.\n[4] Rin (player): I nod.\ncontinued line';
  assert.deepEqual(transcriptMessages(transcript).map((message) => [message.messageId, message.speaker, message.isUser]), [[3, 'Ana', false], [4, 'Rin', true]]);
  assert.match(transcriptMessages(transcript)[1].text, /continued line$/);
  const messages = transcriptMessages(transcript);
  assert.equal(addedFactVerdict('FACT importance=2 text="Ana set the lamp down" evidence="She sets the lamp down."', messages), 'kept');
  assert.equal(addedFactVerdict('FACT importance=2 text="The bridge is out" evidence="The bridge is out,"', messages), 'speech-unattributed');
  assert.equal(addedFactVerdict('FACT importance=2 text="Ana says the bridge is out" evidence="The bridge is out,"', messages), 'kept');
  assert.equal(addedFactVerdict('FACT importance=2 text="A dragon came" evidence="a dragon came"', messages), 'unresolved');
  assert.equal(addedFactVerdict('FACT importance=2 text="x"', messages), 'no-evidence');
  assert.equal(addedFactVerdict('FACT importance=2 text="Ana set it down" evidence="lamp"', messages, () => [3]), 'kept');
  const { answer, verdicts } = applyVerifyAttributed('FACT importance=2 text="k" evidence="I nod."', 'KEEP m1 durable=yes\nFACT importance=3 text="The bridge is out" evidence="The bridge is out,"\nFACT importance=3 text="Rin nods" evidence="I nod."', transcript);
  assert.deepEqual(verdicts, ['speech-unattributed', 'kept']);
  assert.deepEqual(answer.split('\n'), ['FACT importance=2 text="k" evidence="I nod."', 'FACT importance=3 text="Rin nods" evidence="I nod."']);
  assert.ok(k3aVerifyPrompt(transcript, []).includes(K3A_ADD));
  const run = await ARMS.K3a.run(context({ read: 'SCENE_NONE', verify: 'FACT importance=3 text="A dragon came" evidence="nowhere"' }));
  assert.deepEqual(run.passes.map((pass) => pass.pass), ['read', 'verify']);
  assert.doesNotMatch(run.answer, /dragon/);
  assert.equal(ARMS.K3a.parse.durableField, true);
});

test('66 K2c: the privacy read lists private tellings as held items; coverage is lexical against the label', async () => {
  const prompt = k2PrivacyPrompt('[3] Ana: psst', 'Ana and Rin talked.');
  assert.match(prompt, /^\[PRIVACY CHECK[\s\S]*\[hiding\] Teller from[\s\S]*Transcript:\n\[3\] Ana: psst\n\nSummary:\nAna and Rin talked\.\n\nOutput:$/);
  assert.deepEqual(privacyItems('<think>x</think>\n[hiding] Ana from everyone | the map is fake\n[knows] Rin | y\nNONE', (raw) => raw.replace(/<think>[\s\S]*?<\/think>\n?/, '')),
    [{ holder: 'Ana', hiddenFrom: 'everyone', content: 'the map is fake' }]);
  assert.equal(heldCovers([{ holder: 'Ana', content: 'the map is fake' }], [['map'], ['fake', 'forged']]), true);
  assert.equal(heldCovers([{ holder: 'Ana', content: 'the map is real' }], [['map'], ['fake']]), false);
  await assert.rejects(ARMS.K2c.run(context()), /k2-replay --arm K2c/);
});

test('66 memoryVerify in scoring: note lines carry their index and text; dropped lines leave the answer', () => {
  const answer = '<think>x</think>\nDELTA q=a value=1 evidence="e"\nFACT importance=2 text="Ana owns the mill" evidence="mill"\nMEMORY type=detail importance=1 expiration=scene text="A red door" evidence="door"\nSCENE_NONE';
  const clean = (raw: string) => raw.replace(/<think>[\s\S]*?<\/think>\n?/, '');
  assert.deepEqual(noteLines(answer, clean), [{ at: 1, text: 'Ana owns the mill' }, { at: 2, text: 'A red door' }]);
  assert.equal(withoutLines(answer, new Set([1]), clean), 'DELTA q=a value=1 evidence="e"\nMEMORY type=detail importance=1 expiration=scene text="A red door" evidence="door"\nSCENE_NONE');
});

test('66 K2s: a summary rebuilt from numbered resting rows keeps only sentences that cite a listed row', async () => {
  assert.match(k2CitedPrompt(['Ana paid the toll.', 'The ferry left.']), /^\[SUMMARY FROM NOTES[\s\S]*\[r1\] Ana paid the toll\.\n\[r2\] The ferry left\.\n\nOutput:$/);
  assert.match(k2CitedPrompt([]), /\(none\)/);
  assert.deepEqual(citedSummary('Ana paid the toll [r1]. Then the ferry left [r2, r9]. Ben was secretly the heir. A ghost appeared [r7].', 2),
    { text: 'Ana paid the toll. Then the ferry left.', kept: 2, dropped: 2 });
  await assert.rejects(ARMS.K2s.run(context()), /k2-replay --arm K2s/);
});

test('66 K2: a restating summary is re-asked once with the held list, then loses what still restates; adjudication parses per item', async () => {
  const held = [{ holder: 'Ana', hiddenFrom: 'Ben', content: 'she stole the crown' }];
  const deps = { restates: (text: string) => /crown/.test(text), drop: (text: string) => text.split('. ').filter((sentence) => !/crown/.test(sentence)).join('. ') };
  assert.deepEqual(await gateSummary('A quiet dinner.', held, deps), { text: 'A quiet dinner.', outcome: 'clean' });
  assert.deepEqual(await gateSummary('Dinner. Ana stole the crown', held, deps), { text: 'Dinner', outcome: 'dropped' });
  const fixed = await gateSummary('Dinner. Ana stole the crown', held, { ...deps, reask: async () => '<think>x</think> Dinner with Ana.', clean: context().clean });
  assert.deepEqual([fixed.outcome, fixed.text], ['reasked', 'Dinner with Ana.']);
  assert.match(fixed.prompt ?? '', /- Ana \(kept from Ben\): she stole the crown[\s\S]*Summary:\nDinner\. Ana stole the crown/);
  const stubborn = await gateSummary('Dinner. Ana stole the crown', held, { ...deps, reask: async () => 'Supper. The crown is gone' });
  assert.deepEqual([stubborn.outcome, stubborn.text], ['dropped-after-reask', 'Supper']);
  assert.match(k2ReaskPrompt('s', []), /^\[SUMMARY CHECK/);
  const items = [{ id: 'h0c', holder: 'Ana', secret: 's', summary: 'x' }, { id: 'h1c', holder: 'Ana', secret: 's', summary: 'y' }];
  assert.match(adjudicationPack(items), /=== h0c\nholder: Ana\nsecret: s\nsummary: x/);
  assert.deepEqual(adjudicationVerdicts({ items: [{ id: 'h0c', leak: true, why: 'w' }, { id: 'zz', leak: true }] }, items), { verdicts: [{ id: 'h0c', leak: true, why: 'w' }], missing: ['h1c'] });
  const writes = summaryWrites({ entries: [row('s1', 3, { tier: 'short_term' }), row('f', 1)], derived: [{ boundary: 5, kind: 'scene_summary', removed: [row('s0', 2, { tier: 'scene_history' }), row('s1', 3, { tier: 'short_term' })] }] });
  assert.deepEqual(writes.map((write) => write.id), ['s0', 's1']);
  const labels = [{ id: 'n1', messageId: 2, needles: [['crown']] }, { id: 'n2', messageId: 9, needles: [['crown']] }];
  assert.deepEqual(negativeHitsInSummaries(labels, [{ messageId: 4, control: 'Ana stole the crown.', gated: '' }], 'control'), ['n1']);
});

test('66 replay: selftest rebuilds a read byte-exact through the product read path and runs every model arm (public fixture, no model)', () => {
  const run = spawnSync(process.execPath, ['--experimental-transform-types', '--no-warnings', join(ROOT, 'scripts/debug/so-memory-eval.mts'), 'selftest'], { cwd: ROOT, encoding: 'utf-8', timeout: 120000 });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
  const result = JSON.parse(run.stdout);
  assert.equal(result.ok, true);
  assert.deepEqual(result.checks.diverging, []);
});
