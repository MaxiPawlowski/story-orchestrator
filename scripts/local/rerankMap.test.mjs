import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyScoreMap, buildScoreMap, fitIsotonic, MIN_MAP_PAIRS, scoreMapId } from './rerankMap.mjs';

const pairs = (rows) => rows.map(([score, label]) => ({ score, label }));

test('v3.0 92 B3: the isotonic fit pools adjacent violators, so the map never decreases', () => {
    const fit = fitIsotonic(pairs([[0.1, false], [0.2, true], [0.3, false], [0.9, true]]));
    assert.deepEqual(fit.y, [0, 0.5, 1]);
    assert.deepEqual(fit.x.map((value) => Number(value.toFixed(6))), [0.1, 0.25, 0.9]);
    for (let index = 1; index < fit.y.length; index += 1) assert.ok(fit.y[index] >= fit.y[index - 1] && fit.x[index] > fit.x[index - 1]);
    assert.deepEqual(fitIsotonic(pairs([[0.5, true], [0.5, false]])), { x: [0.5], y: [0.5] }, 'equal scores share one block');
});

test('v3.0 92 B3: applying a map interpolates between its points and holds its ends; identity clamps the raw score', () => {
    const map = { kind: 'isotonic', x: [0, 0.5, 1], y: [0.1, 0.5, 0.9] };
    assert.ok(Math.abs(applyScoreMap(map, -1) - 0.1) < 2e-6);
    assert.ok(Math.abs(applyScoreMap(map, 0.25) - 0.3) < 2e-6);
    assert.ok(Math.abs(applyScoreMap(map, 2) - 0.9) < 2e-6);
    const early = { kind: 'isotonic', x: [0.1, 0.5], y: [0.2, 0.8] };
    assert.ok(applyScoreMap(early, 0.95) > applyScoreMap(early, 0.9) && applyScoreMap(early, 0.05) > applyScoreMap(early, 0.01), 'past either end the raw score still breaks the tie');
    assert.equal(applyScoreMap({ kind: 'identity' }, 1.3), 1);
    assert.equal(applyScoreMap({ kind: 'identity' }, 0.42), 0.42);
});

test('v3.0 92 B3: a map is fitted on the tuning split only, with enough labelled scores of both kinds, and its id names its points', () => {
    const many = pairs(Array.from({ length: MIN_MAP_PAIRS }, (_, index) => [index / MIN_MAP_PAIRS, index >= MIN_MAP_PAIRS / 2]));
    const map = buildScoreMap(many, { fitOn: ['lore'], model: 'qwen3-reranker-0.6b-fixed-q8_0+raw' });
    assert.equal(map.kind, 'isotonic');
    assert.equal(map.id, scoreMapId(map));
    assert.match(map.id, /^iso-[0-9a-f]{8}$/);
    assert.equal(map.pairs, MIN_MAP_PAIRS);
    assert.throws(() => buildScoreMap(many, { fitOn: ['lore', 'lore-holdout'], model: 'm' }), /tuning split only/);
    assert.throws(() => buildScoreMap(many.slice(0, 5), { fitOn: ['lore'], model: 'm' }), /at least/);
    assert.throws(() => buildScoreMap(many.map((pair) => ({ ...pair, label: true })), { fitOn: ['lore'], model: 'm' }), /both/);
});

test('v3.0 92 B3: a score is labelled by the case it was asked for: needed entries are positives, matched by the exact request', async () => {
    const { rerankPairs } = await import('./rerankMap.mjs');
    const cases = [{ id: 'A', needed: ['w.1'], entries: [{ uid: 1 }, { uid: 2 }] }];
    const chunksOf = (entry) => [{ request: { state: entry.id, questions: { 'e:0': 1, 'e:1': 2 } }, entries: entry.entries }];
    const calls = [
        { request: { state: 'A', questions: { 'e:0': 1, 'e:1': 2 } }, scores: { 'e:0': 0.9, 'e:1': 0.1 } },
        { request: { state: 'B', questions: {} }, scores: { 'e:0': 0.5 } },
        { request: { state: 'A', questions: { 'e:0': 1, 'e:1': 2 } }, scores: null },
    ];
    assert.deepEqual(rerankPairs(calls, cases, chunksOf, (item) => `w.${item.uid}`), { pairs: [{ score: 0.9, label: true }, { score: 0.1, label: false }], unmatched: 2 });
});
