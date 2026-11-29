import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agreement, chooseThreshold, floorVerdict, lenientStates, majority, notesOf, readSemantic, semanticRequest, splitOf, type TruthRow } from './memoryEvalSemantic.mts';
import { windowStartAt } from './memoryReplay.mts';

const row = (text: string, tier: string, state: 'raw' | 'rejected' = 'raw') => ({ text, tier, state });

test('notesOf: facts tier only for facts, every asserted non-rejected row for any; deduplicated', () => {
  const rows = [row('A lamp burns.', 'facts'), row('A lamp burns.', 'facts'), row('Mara is tired.', 'session_details'), row('bad', 'rejected', 'rejected'), row('Mara suspects Max', 'epistemic:suspects'), row('Mara knows the code', 'epistemic:knows')];
  assert.deepEqual(notesOf(rows, 'facts'), ['A lamp burns.']);
  assert.deepEqual(notesOf(rows, 'any'), ['A lamp burns.', 'Mara is tired.', 'Mara knows the code']);
});

test('semanticRequest: one noul per fact over the notes; none without notes; readSemantic keeps order and gaps', () => {
  const request = semanticRequest(['A lamp burns.'], ['The lamp is lit.', 'The door is open.']);
  assert.deepEqual(Object.keys(request?.questions ?? {}), ['fact:0', 'fact:1']);
  assert.ok(request?.questions['fact:0'].instructions.includes('"The lamp is lit."'));
  assert.equal(semanticRequest([], ['x']), null);
  assert.deepEqual(readSemantic({ 'fact:0': { type: 'noul', noul: 0.9 }, 'fact:1': { type: 'choice' } }, 3), [0.9, null, null]);
});

test('splitOf is stable and splits by label', () => {
  assert.equal(splitOf('T1_a@1#f0'), splitOf('T1_a@1#f0'));
  const sides = new Set(Array.from({ length: 40 }, (_, i) => splitOf(`label-${i}`)));
  assert.deepEqual([...sides].sort(), ['dev', 'held']);
});

test('agreement counts recall and false accept against the truth', () => {
  const result = agreement([{ truth: true, hit: true }, { truth: true, hit: false }, { truth: false, hit: true }, { truth: false, hit: false }, { truth: false, hit: false }]);
  assert.deepEqual([result.tp, result.fn, result.fp, result.tn, result.recall, result.falseAccept], [1, 1, 1, 2, 0.5, 0.333]);
});

const truth = (label: string, arm: string, any: boolean, facts: boolean, pAny: number, pFacts: number, split: 'dev' | 'held' = 'dev'): TruthRow => ({ label, arm, split, truthAny: any, truthFacts: facts, pAny, pFacts });

test('chooseThreshold: highest summed recall with false accept <= 0.10 on both tiers, ties to the higher threshold', () => {
  const dev = [
    ...Array.from({ length: 10 }, (_, i) => truth(`p${i}`, 'a', true, true, 0.65, 0.65)),
    ...Array.from({ length: 10 }, (_, i) => truth(`n${i}`, 'a', false, false, i === 0 ? 0.55 : 0.1, 0.1)),
  ];
  const result = chooseThreshold(dev, [0.3, 0.5, 0.6, 0.7]);
  assert.equal(result.threshold, 0.6);
  assert.equal(chooseThreshold(dev.map((r) => ({ ...r, pAny: r.truthAny ? 0.9 : 0.9 })), [0.5]).threshold, null);
});

test('floorVerdict: pass, fail on recall or matcher margin, no verdict under 20 positives', () => {
  const held = [
    ...Array.from({ length: 22 }, (_, i) => truth(`p${i}`, i % 2 ? 'a' : 'b', true, true, 0.9, 0.9, 'held')),
    ...Array.from({ length: 30 }, (_, i) => truth(`n${i}`, 'a', false, false, 0.1, 0.1, 'held')),
  ];
  assert.equal(floorVerdict(held, 0.5, { any: 0.6, facts: 0.6 }).verdict, 'pass');
  assert.equal(floorVerdict(held, 0.5, { any: 0.95, facts: 0.6 }).verdict, 'fail');
  assert.equal(floorVerdict(held, null, { any: null, facts: null }).verdict, 'fail');
  assert.equal(floorVerdict(held.slice(10), 0.5, { any: null, facts: null }).verdict, 'no-verdict');
});

test('lenientStates: prefix needles, groups in one row unless crossRow', () => {
  const needles = [['gun'], ['advance']];
  assert.equal(lenientStates(['The guns advances.'], needles), true);
  assert.equal(lenientStates(['The guns.', 'It advances.'], needles), false);
  assert.equal(lenientStates(['The guns.', 'It advances.'], needles, { crossRow: true }), true);
  assert.equal(lenientStates(['Nothing.'], needles, { crossRow: true }), false);
});

test('majority needs more than half of the runs', () => {
  const runs = [new Map([['a', true]]), new Map([['a', true]]), new Map([['a', false]])];
  assert.equal(majority(runs, 'a'), true);
  assert.equal(majority(runs.slice(1), 'a'), false);
});

test('windowStartAt: just before the first read that saw the window start, never after the end read time', () => {
  const reads = [{ window: { from: 0, to: 3 }, startedAt: 100 }, { window: { from: 3, to: 6 }, startedAt: 200 }, { window: { from: 6, to: 9 }, startedAt: 300 }] as never;
  assert.equal(windowStartAt({ reads }, { from: 5 }, 1000), 199);
  assert.equal(windowStartAt({ reads }, { from: 5 }, 150), 150);
  assert.equal(windowStartAt({ reads }, { from: 12 }, 1000), 1000);
});
