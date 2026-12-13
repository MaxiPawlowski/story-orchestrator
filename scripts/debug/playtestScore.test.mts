import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metricsOf, packOf, parseLabels, quantile, roundsOf, type ChatMessage } from './so-playtest-score.mts';

const at = (s: number) => new Date(Date.UTC(2026, 11, 13, 20, 0, s)).toISOString();

const chat: ChatMessage[] = [
  { name: 'Narrator', is_user: false, mes: 'Opening.', send_date: at(0) },
  { name: 'You', is_user: true, mes: 'I walk in.', send_date: at(10) },
  { name: 'Narrator', mes: 'The door creaks.', gen_started: at(11), gen_finished: at(40), send_date: at(30) },
  { name: 'Ally', mes: '', gen_started: at(80), gen_finished: at(95), send_date: at(90), swipes: ['', 'Hi'], swipe_info: [{ gen_started: at(41), gen_finished: at(70) }, { gen_started: at(80), gen_finished: at(95) }] },
  { name: 'note', is_system: true, mes: 'note row', send_date: at(71) },
  { name: 'You', is_user: true, mes: 'Hello?', send_date: at(100) },
];

test('rounds group replies under the player line and skip system rows', () => {
  const rounds = roundsOf(chat);
  assert.equal(rounds.length, 2);
  assert.deepEqual(rounds[0].replies, [2, 3]);
  assert.equal(rounds[0].roundMs, 60_000);
  assert.equal(rounds[0].firstMs, 30_000);
  assert.deepEqual(rounds[0].gapsMs, [1_000, 1_000]);
  assert.equal(rounds[1].roundMs, null);
});

test('metrics count turns, empty and swiped replies, silent turns', () => {
  const m = metricsOf(chat);
  assert.equal(m.playerTurns, 2);
  assert.equal(m.replies, 3);
  assert.equal(m.emptyReplies, 1);
  assert.equal(m.swipedReplies, 1);
  assert.equal(m.silentTurns, 1);
  assert.equal(m.systemRows, 1);
  assert.equal(m.roundSeconds.p50, 60);
  assert.equal(m.roundsOver60s, 0);
});

test('quantile of nothing is null', () => {
  assert.equal(quantile([], 0.5), null);
  assert.equal(quantile([3, 1, 2], 0.5), 2);
});

test('pack numbers every message and carries the rubric', () => {
  const pack = packOf(chat);
  assert.match(pack, /\[1\] PLAYER: I walk in\./);
  assert.match(pack, /\[4\] SYSTEM: note row/);
  assert.match(pack, /invented_name/);
});

test('labels keep known categories only and count them', () => {
  const labels = parseLabels('noise {"findings":[{"message":2,"category":"continuity","severity":"high","note":"x"},{"message":3,"category":"bogus","severity":"low"}],"overall":"ok"} tail');
  assert.equal(labels.findings.length, 1);
  assert.equal(labels.counts.continuity, 1);
  assert.equal(labels.severity.high, 1);
  assert.throws(() => parseLabels('no json'));
});
