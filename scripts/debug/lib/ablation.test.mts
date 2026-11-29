import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  armOff, armSettings, armStats, buildPack, choosePoints, contextLines, decide, DECISION_RULE, FEATURES, judgePrompt, packLeaks, pairedDeltas, parseJudge,
  playerTurns, schedule, unknownFeatures, verdicts, type ChatRow, type RunRecord,
} from './ablation.mts';

const chat: ChatRow[] = [
  { name: 'Narrator', mes: 'Rain.' },
  { is_user: true, name: 'P', mes: 'one' },
  { name: 'Ari', mes: 'r1' },
  { name: 'Bo', mes: 'r1b' },
  { is_user: true, name: 'P', mes: 'two' },
  { name: 'Bo', mes: 'r2' },
  { is_user: true, name: 'P', mes: 'three' },
  { is_system: true, name: 'SO', mes: 'note' },
  { is_user: true, name: 'P', mes: 'four' },
  { name: 'Ari', mes: 'r4' },
];

const run = (point: string, seed: number, arm: string, text: string, extra: Partial<RunRecord> = {}): RunRecord => ({
  key: `${point}|${seed}|${arm}`, point, seed, arm, order: 0, at: '2026-11-29T00:00:00Z', ok: true, problems: [],
  turns: [{ player: null, member: 'Ari', ok: true, speaker: 'Ari', text, reasoning: null, replyMs: 1000 }],
  settleMs: 500, settings: {}, promptSha: `${arm}-sha`, tokens: { loud: 100, side: 50, requests: 2, loudRequests: 1, untokenized: 0 }, journal: [], ...extra,
});

test('points: a player line followed by a member reply, newest first; lead turns replay the recorded player lines', () => {
  assert.deepEqual(playerTurns(chat).map((turn) => [turn.playerAt, turn.member]), [[1, 'Ari'], [4, 'Bo'], [8, 'Ari']]);
  const points = choosePoints(chat, 2);
  assert.deepEqual(points.map((point) => [point.id, point.start]), [['p0009', 8], ['p0005', 4]]);
  const led = choosePoints(chat, 5, 1);
  assert.equal(led.length, 2);
  assert.deepEqual(led[0].turns.map((turn) => [turn.player, turn.member]), [[null, 'Bo'], ['four', 'Ari']]);
  assert.equal(led[0].start, 4);
});

test('schedule: one shared on arm per cell, arms rotated cell by cell', () => {
  const cells = schedule(choosePoints(chat, 2), [1, 2], ['inner', 'living']);
  assert.equal(cells.length, 2 * 2 * 3);
  assert.deepEqual(cells.slice(0, 3).map((cell) => cell.arm), ['on', 'off:inner', 'off:living']);
  assert.deepEqual(cells.slice(3, 6).map((cell) => cell.arm), ['off:inner', 'off:living', 'on']);
  assert.equal(new Set(cells.map((cell) => cell.key)).size, cells.length);
});

test('arm settings: baseline for every planned path, the arm feature off', () => {
  const baseline = { 'memory.innerBeat': true, 'judge.uses.sceneTrigger': true, 'judge.uses.sceneTracker': false };
  assert.deepEqual(armSettings('on', baseline, ['inner', 'scene']), baseline);
  assert.deepEqual(armSettings(armOff('scene'), baseline, ['inner', 'scene']), { 'memory.innerBeat': true, 'judge.uses.sceneTrigger': false, 'judge.uses.sceneTracker': false });
  assert.deepEqual(unknownFeatures(['inner', 'nope']), ['nope']);
  for (const feature of Object.values(FEATURES)) assert.ok(Object.values(feature.off).every((value) => value === false), feature.id);
});

test('paired deltas: on minus off per cell, prompt change counted', () => {
  const runs = [
    run('p1', 1, 'on', 'a', { turns: [{ player: null, member: 'Ari', ok: true, speaker: 'Ari', text: 'a', reasoning: null, replyMs: 3000 }] }),
    run('p1', 1, 'off:inner', 'b', { turns: [{ player: null, member: 'Ari', ok: true, speaker: 'Ari', text: 'b', reasoning: null, replyMs: 1000 }], tokens: { loud: 80, side: 10, requests: 1, loudRequests: 1, untokenized: 0 } }),
    run('p2', 1, 'on', 'c', { promptSha: 'same' }),
    run('p2', 1, 'off:inner', 'c', { promptSha: 'same' }),
    run('p3', 1, 'on', 'x'),
  ];
  const delta = pairedDeltas(runs, 'inner');
  assert.equal(delta.pairs, 2);
  assert.equal(delta.promptChanged, 1);
  assert.equal(delta.replyMs, 0);
  const stats = armStats(runs.filter((record) => record.arm === 'on'));
  assert.equal(stats.ok, 3);
});

test('pack: blind, identical replies are ties not sent, no arm or feature named', () => {
  const runs = [run('p1', 1, 'on', 'warm reply'), run('p1', 1, 'off:inner', 'cold reply'), run('p2', 1, 'on', 'same'), run('p2', 1, 'off:inner', 'same'), run('p1', 1, 'off:living', 'other')];
  const built = buildPack('s1', runs, ['inner', 'living'], () => [{ who: 'Player', text: 'hi' }]);
  assert.equal(built.pairs.length, 2);
  assert.deepEqual(built.key.identical, [{ feature: 'inner', point: 'p2', seed: 1 }]);
  assert.deepEqual(packLeaks(built.pairs, ['off:', 'inner beat', 'living director']), []);
  const again = buildPack('s1', runs, ['inner', 'living'], () => []);
  assert.deepEqual(again.key.pairs, built.key.pairs);
  for (const pair of built.pairs) {
    const sealed = built.key.pairs[pair.id];
    const onText = sealed.feature === 'inner' ? 'warm reply' : 'warm reply';
    assert.equal(pair[sealed.A === 'on' ? 'A' : 'B'].lines[0].text, onText);
  }
});

test('rater prompt forbids sub-agents; parse refuses malformed answers', () => {
  const prompt = judgePrompt({ id: 'x', context: [{ who: 'Player', text: 'hi' }], A: { lines: [{ who: 'Ari', text: 'a' }] }, B: { lines: [{ who: 'Ari', text: 'b' }] } });
  assert.match(prompt, /Do not spawn sub-agents/);
  assert.deepEqual(parseJudge('ok {"A":4,"B":2,"prefer":"A","why":"w"}'), { A: 4, B: 2, prefer: 'A', why: 'w' });
  assert.ok('problem' in parseJudge('{"A":6,"B":2,"prefer":"A"}'));
  assert.ok('problem' in parseJudge('{"A":3,"B":2,"prefer":"left"}'));
  assert.ok('problem' in parseJudge('no json'));
});

test('decision rule is the predeclared one and applies at its edges', () => {
  assert.equal(DECISION_RULE.minPairs, 20);
  assert.equal(DECISION_RULE.valueShare, 0.55);
  assert.equal(DECISION_RULE.lossShare, 0.55);
  assert.equal(decide(19, 19, 0), 'insufficient');
  assert.equal(decide(20, 11, 0), 'shows-value');
  assert.equal(decide(20, 10, 0), 'no-measured-value');
  assert.equal(decide(20, 0, 11), 'shows-loss');
});

test('verdicts: wins from the sealed key, identical pairs count as ties', () => {
  const key = {
    format: 'k', seed: 's', identical: [{ feature: 'inner', point: 'p9', seed: 1 }],
    pairs: { a: { feature: 'inner', point: 'p1', seed: 1, A: 'on' as const, B: 'off' as const }, b: { feature: 'inner', point: 'p2', seed: 1, A: 'off' as const, B: 'on' as const }, c: { feature: 'inner', point: 'p3', seed: 1, A: 'on' as const, B: 'off' as const } },
  };
  const [row] = verdicts({ a: { A: 4, B: 3, prefer: 'A', why: null }, b: { A: 4, B: 3, prefer: 'A', why: null }, c: { A: 3, B: 3, prefer: 'tie', why: null } }, key, ['inner']);
  assert.deepEqual([row.pairs, row.rated, row.wins, row.losses, row.ties, row.decision], [4, 3, 1, 1, 2, 'insufficient']);
  assert.equal(row.meanOn, 3.333);
});

test('context lines skip system rows and stop at the cut', () => {
  assert.deepEqual(contextLines(chat, 8).map((line) => line.text), ['Rain.', 'one', 'r1', 'r1b', 'two', 'r2', 'three', 'four']);
  assert.deepEqual(contextLines(chat, 4, 2).map((line) => line.who), ['Bo', 'Player']);
});
