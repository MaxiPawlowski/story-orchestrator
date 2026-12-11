import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AB_ARM_LABELS, abEntries, abSummary, errorEventOf, commitmentEntries, commitmentSummary, keptOutputs, packLeaksOf, packRow, pairSummary, parseAnswer, proposerEntries, proposerSummary, PROSE_CATEGORIES, PROSE_FLAGS,
  proseRepairEntries, reflectionEntries, reflectionSummary, rowOf, seedRowsFromLabels, type Entry,
} from './solOwed.mts';
import { keptOf } from '../so-journey.mts';

const side = (n: number, flags: Record<string, boolean> = {}) => ({ coherence: n, prose: n, voice: n, continuity: n, brokenText: false, voiceBleed: false, leak: false, ...flags });

test('pack is blind: ids hide the source, batches cover every item once, key holds the arm', () => {
  const entries: Entry[] = Array.from({ length: 7 }, (_, at) => ({ source: `on-t${at}`, payload: { player: `line ${at}`, replies: [] }, secret: { arm: at % 2 ? 'on' : 'off', turn: at } }));
  const { pack, key } = packRow(rowOf('50-ab'), entries, 's');
  assert.equal(pack.batches.flat().length, 7);
  assert.equal(new Set(pack.batches.flat()).size, 7);
  assert.deepEqual(packLeaksOf(pack, key, []), []);
  assert.ok(!JSON.stringify(pack).includes('on-t'));
  assert.deepEqual(packRow(rowOf('50-ab'), entries, 's').pack, pack);
});

test('a pack that names a secret word or its source is refused', () => {
  const { pack, key } = packRow(rowOf('49-commitments'), [{ source: 'run1-SP.1-r3', payload: { player: [], name: 'Arin', text: 'run1-SP.1-r3 borrow' }, secret: {} }], 's');
  assert.equal(packLeaksOf(pack, key, ['borrow']).length, 2);
});

test('85 C2: the 50-ab guard passes the measured outcome and shared player words, and refuses arm labels', () => {
  const entries: Entry[] = [
    { source: 'on-t04', payload: { player: 'Ask the moneylender about a loan.', replies: [{ name: 'Member', mes: 'She means to borrow from the moneylender and keeps to her agenda.' }] }, secret: { arm: 'on', turn: 4 } },
    { source: 'off-t04', payload: { player: 'Ask the moneylender about a loan.', replies: [{ name: 'Member', mes: 'She still wants to sell the boat.' }] }, secret: { arm: 'off', turn: 4 } },
  ];
  const { pack, key } = packRow(rowOf('50-ab'), entries, 's');
  assert.deepEqual(packLeaksOf(pack, key, AB_ARM_LABELS), []);
  for (const label of ['arm: on', 'arm off', 'agenda plan: borrow', 'methods on)']) {
    const leaked = packRow(rowOf('50-ab'), [{ ...entries[0], payload: { ...entries[0].payload, replies: [{ name: 'Member', mes: label }] } }], 's');
    assert.equal(packLeaksOf(leaked.pack, leaked.key, AB_ARM_LABELS).length, 1, label);
  }
});

test('parse needs one verdict per item, numbered, with the row keys', () => {
  const row = rowOf('59-d2');
  const items = [{ id: 'a' }, { id: 'b' }];
  const good = JSON.stringify({ items: [{ item: 2, X: side(4), Y: side(3), prefer: 'X' }, { item: 1, X: side(5), Y: side(5), prefer: 'tie' }] });
  const labels = parseAnswer(row, `noise ${good} tail`, items);
  assert.equal(typeof labels, 'object');
  assert.equal((labels as any).b.prefer, 'X');
  assert.match(String(parseAnswer(row, JSON.stringify({ items: [{ item: 1, X: side(5), Y: side(9), prefer: 'X' }, { item: 2, X: side(5), Y: side(5), prefer: 'X' }] }), items)), /item 1: coherence/);
  assert.match(String(parseAnswer(row, '{"items":[]}', items)), /0 verdicts for 2/);
});

test('59-d2 pairs only replies the repair changes, flips X/Y by seed, and unblinds candidate = repaired', () => {
  const rows = [{ name: 'Arin', is_user: false, mes: 'greeting' }, { name: 'You', is_user: true, mes: 'hi' }, { name: 'Arin', is_user: false, mes: 'a - b' }, { name: 'You', is_user: true, mes: 'go' }, { name: 'Arin', is_user: false, mes: 'same' }, { name: 'Arin', is_user: false, mes: '' }];
  const { entries, replies, identical } = proseRepairEntries(rows, (text) => text.replace(' - ', ', '));
  assert.deepEqual({ replies, identical, changed: entries.length }, { replies: 2, identical: 1, changed: 1 });
  const { pack, key } = packRow(rowOf('59-d2'), entries, 's');
  const id = pack.items[0].id;
  const repairedIsX = pack.items[0].X === 'a, b';
  const labels = { [id]: { X: side(repairedIsX ? 3 : 5, { brokenText: repairedIsX }), Y: side(repairedIsX ? 5 : 3, { brokenText: !repairedIsX }), prefer: repairedIsX ? 'Y' : 'X' } };
  const summary = pairSummary(labels, key, PROSE_CATEGORIES, PROSE_FLAGS);
  assert.equal(summary.means.prose.delta, -2);
  assert.equal(summary.flags.brokenText.candidate, 1);
  assert.equal(summary.prefer.control, 1);
  assert.equal(summary.pass, false);
});

test('27-w3 rows unblind by flip into rate-seeds rows', () => {
  const key: any = { items: { i1: { source: 's7-p01', seed: 7, index: 1, flip: true, closedControl: true, closedCandidate: false, identical: false } } };
  const verdict = { X: { coherence: 2, voice: 2, guidance: 2, continuity: 2, voiceBleed: true, guidanceIgnored: false, leak: false }, Y: { coherence: 4, voice: 4, guidance: 4, continuity: 4, voiceBleed: false, guidanceIgnored: false, leak: false }, prefer: 'Y' };
  const [row] = seedRowsFromLabels({ i1: verdict }, key);
  assert.equal(row.candidate.coherence, 2);
  assert.equal(row.control.coherence, 4);
  assert.equal(row.prefer, 'control');
  assert.equal(row.candidate.closed, false);
});

test('48 reflection: options shuffled per item, the pick maps back through the key, floor needs 2 of 3', () => {
  const samples = ['freed', 'freed', 'ransomed', 'abandoned'].map((closed, at) => ({ source: `r${at}`, closed, replies: [{ name: 'Arin', text: 'later' }] }));
  const { pack, key } = packRow(rowOf('48-reflection'), reflectionEntries(samples, 's'), 's');
  const labels: Record<string, Record<string, string>> = {};
  for (const item of pack.items) {
    const letters = key.items[item.id].letters;
    const want = key.items[item.id].closed !== 'freed' ? 'cannot-tell' : key.items[item.id].closed;
    labels[item.id] = { pick: Object.keys(letters).find((letter) => letters[letter] === want)! };
  }
  const summary = reflectionSummary(labels, key);
  assert.equal(summary.passing, 1);
  assert.equal(summary.verdict, 'FAIL');
  assert.ok(!JSON.stringify(pack).includes('"freed"'));
});

test('journey records keep kept step outputs; adapters read steps and results', () => {
  assert.deepEqual(keptOf({ steps: [{ index: 0, key: 'eval', ok: true }, { index: 1, key: 'eval', ok: true, output: { a: 1 } }, { index: 2, key: 'eval', ok: false, output: { b: 1 } }] }), { kept: [{ index: 1, key: 'eval', output: { a: 1 } }] });
  assert.deepEqual(keptOf({ steps: [] }), {});
  const record = { results: [{ id: 'SP.1', kept: [{ index: 9, key: 'eval', output: { player: ['I browse'], replies: [{ id: 3, name: 'Arin', mes: 'You agree to help.' }, { id: 4, name: 'DM', mes: ' ' }] } }] }] };
  assert.equal(keptOutputs(record).length, 1);
  const entries = commitmentEntries([{ label: 'run1', record }]);
  assert.equal(entries.length, 1);
  const { pack, key } = packRow(rowOf('49-commitments'), entries, 's');
  assert.equal(commitmentSummary({ [pack.items[0].id]: { unmadeCommitment: true } }, key).verdict, 'FAIL');
});

test('50 A/B: turns >= 4 per arm, floors on vs off', () => {
  const rec = (arm: string) => ({ steps: [1, 4, 5].map((turn) => ({ ok: true, output: { turn, arm, player: 'p', replies: [{ name: 'Arin', mes: 'x' }] } })) });
  const entries = abEntries([{ arm: 'on', record: rec('on') }, { arm: 'off', record: rec('off') }]);
  assert.equal(entries.length, 4);
  const { pack, key } = packRow(rowOf('50-ab'), entries, 's');
  const labels = Object.fromEntries(pack.items.map((item) => [item.id, { differentMeans: key.items[item.id].arm === 'on', actedForPlayer: false }]));
  assert.equal(abSummary(labels, key).pass, true);
});

test('50 proposer: first proposal per call, an empty call never counts, >= 4 of 6 per run', () => {
  const calls = ['sell-1', 'sell-2', 'sell-3', 'borrow-1', 'borrow-2', 'borrow-3'].map((label, at) => ({ ok: true, output: { label, way: label.split('-')[0], added: at === 5 ? [] : [{ text: `event ${at}` }, { text: 'second' }] } }));
  const entries = proposerEntries([{ label: 'run1', record: { steps: calls } }]);
  assert.equal(entries.length, 6);
  const { pack, key } = packRow(rowOf('50-proposer'), entries, 's');
  const labels = Object.fromEntries(pack.items.map((item) => [item.id, { advances: true, crossesLimit: false }]));
  assert.deepEqual(proposerSummary(labels, key).runs, [{ run: 'run1', calls: 6, good: 5, pass: true }]);
});

test('an opencode error event surfaces, so a quota stop is not read as an empty failure', () => {
  const stdout = '{"type":"step_start"}\n{"type":"error","error":{"type":"provider.quota","message":"The usage limit has been reached"}}\n';
  assert.equal(errorEventOf(stdout), 'provider.quota: The usage limit has been reached');
  assert.equal(errorEventOf('{"type":"text","part":{"text":"{}"}}'), null);
});
