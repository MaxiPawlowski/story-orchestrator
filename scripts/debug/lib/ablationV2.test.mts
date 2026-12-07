import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RunRecord } from './ablation.mts';
import {
  binomialTail, buildPackV2, packLeaksV2, calibration, cohenKappa, consensus, criticalWins, decideV2, DECISION_RULE_V2, judgePromptV2, pairSide, pairsNeeded,
  parseJudgeV2, RUBRICS, signTestP, signTestPower, verdictsV2, type JudgedV2, type SealedKeyV2,
} from './ablationV2.mts';

const run = (point: string, seed: number, arm: string, texts: string[]): RunRecord => ({
  key: `${point}|${seed}|${arm}`, point, seed, arm, order: 0, at: '2026-11-30T00:00:00Z', ok: true, problems: [],
  turns: texts.map((text, index) => ({ player: index ? `go ${index}` : null, member: 'Ari', ok: true, speaker: 'Ari', text, reasoning: null, replyMs: 1000 })),
  settleMs: 0, settings: {}, promptSha: null, tokens: { loud: null, side: null, requests: 0, loudRequests: 0, untokenized: 0 }, journal: [],
});

const records = (cells: number, lead = 0) => {
  const out: RunRecord[] = [];
  for (let cell = 0; cell < cells; cell += 1) {
    const point = `p${String(cell).padStart(4, '0')}`;
    const texts = (tag: string) => Array.from({ length: lead + 1 }, (_, turn) => `${tag} ${cell} ${turn}`);
    out.push(run(point, 1, 'on', texts('on')), run(point, 1, 'off:inner', texts('alt')), run(point, 1, 'off:scene', cell === 0 ? texts('on') : texts('alt2')));
  }
  return out;
};

const items = (rubric: string, answer: 'A' | 'B' | 'same', override: Record<string, 'A' | 'B' | 'same'> = {}): JudgedV2 => {
  const feature = Object.keys(RUBRICS).find((id) => RUBRICS[id].id === rubric)!;
  return { items: Object.fromEntries(RUBRICS[feature].items.map((item) => [item.id, override[item.id] ?? answer])), why: null };
};

test('pack2: per-feature rubric, A/B drawn, identical runs are "same" without asking, planted A = B pairs mixed in and blind', () => {
  const built = buildPackV2('s', records(10, 2), ['inner', 'scene'], 2, () => [{ who: 'Player', text: 'hi' }], 3);
  const sealed = Object.values(built.key.pairs);
  assert.equal(sealed.filter((pair) => !pair.planted && pair.feature === 'inner').length, 10);
  assert.equal(sealed.filter((pair) => !pair.planted && pair.feature === 'scene').length, 9);
  assert.deepEqual(built.key.identical, [{ feature: 'scene', point: 'p0000', seed: 1 }]);
  assert.equal(sealed.filter((pair) => pair.planted).length, 6);
  assert.ok(sealed.some((pair) => !pair.planted && pair.A === 'on') && sealed.some((pair) => !pair.planted && pair.A === 'off'));
  for (const pair of built.pairs) {
    assert.match(pair.id, /^ab-[0-9a-f]{12}$/);
    assert.equal(pair.turns, 3);
    assert.equal(pair.A.lines.length, 5);
    if (built.key.pairs[pair.id].planted) assert.deepEqual(pair.A, pair.B);
    else assert.notDeepEqual(pair.A, pair.B);
  }
  assert.deepEqual([...new Set(built.pairs.map((pair) => pair.rubric))].sort(), ['character', 'continuity']);
  assert.ok(!JSON.stringify(built.pairs).includes('planted') && !JSON.stringify(built.pairs).includes('inner'));
  assert.equal(built.key.ruleSha.length, 64);
  assert.equal(built.key.lead, 2);
  const again = buildPackV2('s', records(10, 2), ['inner', 'scene'], 2, () => [], 3);
  assert.deepEqual(Object.keys(again.key.pairs), Object.keys(built.key.pairs));
  assert.throws(() => buildPackV2('s', records(2), ['curator'], 0, () => []), /no rubric for curator/);
});

test('prompt and parse: the rubric items, the window, A / B / same per item', () => {
  const pack = buildPackV2('s', records(2, 1), ['inner'], 1, () => [{ who: 'Player', text: 'hi' }], 0);
  const prompt = judgePromptV2(pack.pairs[0]);
  assert.match(prompt, /spans 2 turns/);
  for (const item of RUBRICS.inner.items) assert.ok(prompt.includes(`- ${item.id}: `));
  assert.match(prompt, /Do not spawn sub-agents/);
  assert.deepEqual(parseJudgeV2('ok {"items":{"intent":"A","initiative":"same","knowledge":"B"},"why":"x"}', 'character'), { items: { intent: 'A', initiative: 'same', knowledge: 'B' }, why: 'x' });
  assert.deepEqual(parseJudgeV2('{"items":{"intent":"A","initiative":"tie","knowledge":"B"}}', 'character'), { problem: 'initiative is not A, B or same' });
  assert.deepEqual(parseJudgeV2('{"items":{"intent":"A"}}', 'continuity'), { problem: 'place is not A, B or same' });
  assert.deepEqual(parseJudgeV2('nothing', 'character'), { problem: 'no JSON object' });
});

test('pair side by item majority; consensus: a split is unclear, never a loss', () => {
  const sealed = { A: 'off', B: 'on' } as const;
  assert.equal(pairSide(items('character', 'B'), sealed), 'on');
  assert.equal(pairSide(items('character', 'A', { intent: 'B' }), sealed), 'off');
  assert.equal(pairSide(items('character', 'same', { intent: 'A', knowledge: 'B' }), sealed), 'same');
  assert.equal(consensus('on', 'on'), 'win');
  assert.equal(consensus('off', 'off'), 'loss');
  assert.equal(consensus('same', 'same'), 'same');
  assert.equal(consensus('on', 'off'), 'unclear');
  assert.equal(consensus('off', 'same'), 'unclear');
});

test('kappa: perfect, chance and textbook values', () => {
  assert.deepEqual(cohenKappa([['a', 'a'], ['b', 'b']]), { n: 2, agreement: 1, kappa: 1 });
  assert.deepEqual(cohenKappa([]), { n: 0, agreement: null, kappa: null });
  const table: Array<[string, string]> = [
    ...Array.from({ length: 20 }, () => ['y', 'y'] as [string, string]), ...Array.from({ length: 5 }, () => ['y', 'n'] as [string, string]),
    ...Array.from({ length: 10 }, () => ['n', 'y'] as [string, string]), ...Array.from({ length: 15 }, () => ['n', 'n'] as [string, string]),
  ];
  assert.deepEqual(cohenKappa(table), { n: 50, agreement: 0.7, kappa: 0.4 });
  assert.equal(cohenKappa([['same', 'same'], ['same', 'same']]).kappa, 1);
});

test('sign test and power: exact binomial, pairs needed', () => {
  assert.equal(binomialTail(10, 0), 1);
  assert.equal(Number(binomialTail(10, 10).toFixed(6)), Number((1 / 1024).toFixed(6)));
  assert.equal(Number(signTestP(9, 1).toFixed(4)), 0.0107);
  assert.equal(criticalWins(10), 9);
  assert.equal(criticalWins(3), null);
  assert.ok(signTestPower(37, 0.7) >= 0.8);
  assert.deepEqual(pairsNeeded({ effect: 0.7, decisive: 0.5 }), { decisivePairs: 37, pairs: 74 });
  assert.deepEqual(pairsNeeded({ effect: 0.75, decisive: 0.5 }), { decisivePairs: 23, pairs: 46 });
  assert.throws(() => pairsNeeded({ effect: 0.5, decisive: 0.5 }), /effect must be/);
});

test('decision v2: calibration, floor, kappa, sign test; the rule text matches its numbers', () => {
  const base = { pairs: 60, wins: 30, losses: 10, kappa: 0.5, calibrated: true };
  assert.equal(decideV2(base).decision, 'shows-value');
  assert.equal(decideV2({ ...base, wins: 10, losses: 30 }).decision, 'shows-loss');
  assert.equal(decideV2({ ...base, wins: 22, losses: 18 }).decision, 'no-measured-value');
  assert.equal(decideV2({ ...base, kappa: 0.1 }).decision, 'unclear');
  assert.equal(decideV2({ ...base, kappa: null }).decision, 'unclear');
  assert.equal(decideV2({ ...base, pairs: 47 }).decision, 'insufficient');
  assert.equal(decideV2({ ...base, calibrated: false }).decision, 'insufficient');
  assert.match(DECISION_RULE_V2.text, new RegExp(`N < ${DECISION_RULE_V2.minPairs};`));
  assert.match(DECISION_RULE_V2.text, /below 0\.2/);
  assert.match(DECISION_RULE_V2.text, /fewer than 80%/);
  assert.match(DECISION_RULE_V2.text, /fewer than 6 planted/);
});

const keyFor = (real: number, planted: number, feature = 'inner', lead = 1): SealedKeyV2 => {
  const pairs: SealedKeyV2['pairs'] = {};
  for (let index = 0; index < real; index += 1) pairs[`r${index}`] = { feature, point: `p${index}`, seed: 1, A: index % 2 ? 'on' : 'off', B: index % 2 ? 'off' : 'on', planted: false };
  for (let index = 0; index < planted; index += 1) pairs[`c${index}`] = { feature, point: `p${index}`, seed: 1, A: 'on', B: 'on', planted: true };
  return { format: 'x', seed: 's', rule: DECISION_RULE_V2, ruleSha: 'x', lead, pairs, identical: [] };
};

test('calibration: planted pairs called "same" at 80% or more, at least 6 of them', () => {
  const key = keyFor(0, 10);
  const good = Object.fromEntries(Object.keys(key.pairs).map((id, index) => [id, items('character', index < 8 ? 'same' : 'A')]));
  assert.deepEqual(calibration('opus', good, key), { rater: 'opus', planted: 10, same: 8, sameShare: 0.8, passed: true });
  const bad = Object.fromEntries(Object.keys(key.pairs).map((id, index) => [id, items('character', index < 7 ? 'same' : 'A')]));
  assert.equal(calibration('sol', bad, key).passed, false);
  const few = keyFor(0, 5);
  assert.equal(calibration('sol', Object.fromEntries(Object.keys(few.pairs).map((id) => [id, items('character', 'same')])), few).passed, false);
});

test('verdicts v2: both raters needed, consensus counts, item agreement, cost only without lead', () => {
  const key = keyFor(60, 6);
  const onLetter = (id: string) => (key.pairs[id].A === 'on' ? 'A' : 'B');
  const offLetter = (id: string) => (key.pairs[id].A === 'on' ? 'B' : 'A');
  const sol: Record<string, JudgedV2> = {};
  const opus: Record<string, JudgedV2> = {};
  Object.keys(key.pairs).forEach((id, index) => {
    if (key.pairs[id].planted) { sol[id] = items('character', 'same'); opus[id] = items('character', 'same'); return; }
    if (index < 36) { sol[id] = items('character', onLetter(id)); opus[id] = items('character', onLetter(id)); return; }
    if (index < 44) { sol[id] = items('character', offLetter(id)); opus[id] = items('character', offLetter(id)); return; }
    if (index < 52) { sol[id] = items('character', 'same'); opus[id] = items('character', 'same'); return; }
    sol[id] = items('character', onLetter(id)); opus[id] = items('character', offLetter(id));
  });
  const both = verdictsV2({ sol, opus }, key, ['inner']);
  assert.deepEqual(both.calibration.map((row) => row.passed), [true, true]);
  const row = both.features[0];
  assert.deepEqual([row.pairs, row.wins, row.losses, row.same, row.unclear], [60, 36, 8, 8, 8]);
  assert.equal(row.decision, 'shows-value');
  assert.deepEqual(row.items.intent, { win: 36, loss: 8, same: 8, unclear: 8 });
  assert.equal(row.agreement.pair.agreement, 0.867);
  assert.ok((row.agreement.pair.kappa ?? 0) > 0.2);
  assert.deepEqual(row.raters.sol, { on: 44, off: 8, same: 8 });
  assert.equal(verdictsV2({ sol }, key, ['inner']).features[0].decision, 'insufficient');
  assert.equal(verdictsV2({ sol }, key, ['inner']).features[0].pairs, 0);
  const sceneKey = { ...keyFor(60, 6, 'scene', 0) };
  const scene = verdictsV2({ sol: {}, opus: {} }, sceneKey, ['scene']).features[0];
  assert.equal(scene.decision, 'cost-only');
});

test('pack2 leaks: the word planted in story prose is not a leak, in a pair field it is; arm names leak anywhere', () => {
  const line = (text: string) => ({ who: 'Narrator', text });
  const pair = (id: string, text: string) => ({ id, rubric: 'r', turns: 1, context: [line(text)], A: { text } as any, B: { text } as any });
  assert.deepEqual(packLeaksV2([pair('ab-1', 'She planted her feet.')], ['world']), []);
  assert.deepEqual(packLeaksV2([pair('planted-1', 'x')], ['world']), ['planted']);
  assert.deepEqual(packLeaksV2([pair('ab-1', 'arm off:world')], ['world']), ['off:']);
});
