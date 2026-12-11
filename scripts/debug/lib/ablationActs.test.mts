import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChatRow } from './ablation.mts';
import {
  actingPoints, corpusReads, decide, journalActs, MIN_ACTING_POINTS, multiChatPoints, placeBreakActs, recordedSummaries, removalHoldActs, summaryPrivacyActs, toldRetiresActs, summedActs,
  type ActsKit, type Markers,
} from './ablationActs.mts';

const audit = (at: string, from: number, to: number, raw: string, accepted: Array<{ q: string; v: unknown; evidence: string }> = [], chatId = 'c1') =>
  ({ kind: 'audit', at, chatId, messageId: to, detail: { reason: 'cadence', window: { from, to }, accepted, rawResponse: raw } });

const chat = (turns: number): ChatRow[] => Array.from({ length: turns }, (_, turn) => [
  { is_user: true, name: 'P', mes: `player ${turn}` },
  { is_user: false, name: 'Ari', mes: `reply ${turn}` },
]).flat();

const kit = (overrides: Partial<ActsKit> = {}): ActsKit => ({
  initialValues: () => ({ trust: 2 }),
  removalsHeld: (values, readings) => readings.filter((reading) => reading.delta.q === 'trust' && Number(reading.delta.v) < Number(values.trust) && reading.evidence.split(' ').length < 2).length,
  ledgerSignals: (raw) => raw.split('\n').filter((line) => line.startsWith('[state:')).map((line) => line.slice(7)),
  flipsHeld: (signals, ledger, scene) => signals.filter((signal) => ledger.length > 0 && ledger.at(-1) !== signal && !scene.some((text) => text.includes(String(signal)))).length,
  applyLedger: (ledger, signals) => [...ledger, ...signals],
  epistemicSignals: (raw) => raw.split('\n').filter((line) => line.startsWith('[knows] ')).map((line) => ({ tag: 'knows', subject: line.slice(8).split(':')[0], content: line.split(':')[1] ?? '' })),
  told: (row, signals) => signals.some((signal) => signal.subject === row.hiddenFrom && signal.content.includes(String(row.content))),
  restates: (text, rows) => rows.some((row) => text.includes(String(row.content))),
  ...overrides,
});

test('corpusReads keeps one copy of each audit of the chat, in time order', () => {
  const rows = [audit('2026-11-30T10:00:02Z', 2, 3, 'b'), audit('2026-11-30T10:00:01Z', 0, 1, 'a'), audit('2026-11-30T10:00:01Z', 0, 1, 'a'), audit('2026-11-30T10:00:03Z', 4, 5, 'x', [], 'c2'), { kind: 'delta', chatId: 'c1' }];
  assert.deepEqual(corpusReads(rows, 'c1').map((read) => read.raw), ['a', 'b']);
});

test('journalActs collects the message of every marker row of the chat', () => {
  const markers: Markers = { removalHold: (s) => s.includes('held'), summaryPrivacy: (s) => s.endsWith('reasked'), toldRetires: (s) => s.includes('retired'), placeBreaks: () => false };
  const rows = [
    { chatId: 'c1', messageId: 9, summary: '1 ledger change(s) held' }, { chatId: 'c1', messageId: 4, summary: '2 removal reading(s) held' },
    { chatId: 'c2', messageId: 5, summary: '1 held' }, { chatId: 'c1', messageId: 7, summary: 'summary privacy check: clean' },
    { chatId: 'c1', messageId: 8, summary: 'summary privacy check: reasked' }, { chatId: 'c1', messageId: -1, summary: 'held' },
  ];
  assert.deepEqual(journalActs(rows, 'c1', markers), { removalHold: [4, 9], summaryPrivacy: [8], toldRetires: [], placeBreaks: [] });
});

test('removalHoldActs counts a weak step down and an unshown ledger flip, on the recorded trajectory', () => {
  const reads = corpusReads([
    audit('2026-11-30T10:00:01Z', 0, 1, '[state:inn'),
    audit('2026-11-30T10:00:02Z', 2, 3, '[state:mill', [{ q: 'trust', v: 1, evidence: 'Traitor' }]),
    audit('2026-11-30T10:00:03Z', 4, 5, '[state:reply 2', [{ q: 'trust', v: 0, evidence: 'You lied to me twice.' }]),
  ], 'c1');
  assert.deepEqual(removalHoldActs(reads, chat(3), kit()), [{ messageId: 3, removals: 1, flips: 1 }]);
});

test('toldRetiresActs retires each secret row once, at the first later told line, from reads or recorded knows rows', () => {
  const reads = corpusReads([audit('2026-11-30T10:00:01Z', 0, 5, '[knows] Oren:the clan exile'), audit('2026-11-30T10:00:02Z', 6, 9, '[knows] Oren:the clan exile')], 'c1');
  const protect = [{ messageId: 2, hiddenFrom: 'Oren', content: 'the clan exile' }, { messageId: 7, hiddenFrom: 'Oren', content: 'the buried ledger' }, { messageId: 8, hiddenFrom: 'Pell', content: 'the clan exile' }];
  assert.deepEqual(toldRetiresActs(reads, protect, [{ tag: 'knows', subject: 'Oren', content: 'the buried ledger', messageId: 12 }], kit()), [5, 12]);
});

test('recordedSummaries rebuilds every summary text from the store and the later writes, and summaryPrivacyActs checks rows made before each', () => {
  const memory = {
    entries: [{ id: 's3', tier: 'short_term', text: 'third, the clan exile' }],
    derived: [
      { kind: 'short_term', messageId: 4, outputId: 's1', range: { from: 0, to: 4 } },
      { kind: 'dedup', messageId: 5, outputId: 'x' },
      { kind: 'short_term', messageId: 8, outputId: 's2', removed: [{ id: 's1', text: 'first, the clan exile' }] },
      { kind: 'short_term', messageId: 12, outputId: 's3', removed: [{ id: 's2', text: 'second' }] },
    ],
  };
  const summaries = recordedSummaries(memory);
  assert.deepEqual(summaries.map((summary) => [summary.messageId, summary.text]), [[4, 'first, the clan exile'], [8, 'second'], [12, 'third, the clan exile']]);
  assert.deepEqual(summaryPrivacyActs(summaries, [{ messageId: 6, content: 'the clan exile' }], kit()), [12]);
});

test('placeBreakActs keeps agreed place changes only, once each', () => {
  assert.deepEqual(placeBreakActs([{ at: 0, by: 'first' }, { at: 23, by: 'break' }, { at: 186, by: 'agree' }, { at: 186, by: 'agree' }, { at: 297, by: 'agree' }]), [186, 297]);
});

test('decide: run at the floor, needs-model only when a model read is owed and the candidates could reach it, else too rare', () => {
  assert.equal(decide(MIN_ACTING_POINTS, 30, false), 'run');
  assert.equal(decide(MIN_ACTING_POINTS - 1, 330, false), 'too-rare');
  assert.equal(decide(1, 32, true), 'needs-model');
  assert.equal(decide(1, MIN_ACTING_POINTS - 1, true), 'too-rare');
});

test('actingPoints opens each window on the turn holding the act, latest first, and drops acts too late for the lead', () => {
  const rows = chat(6);
  const points = actingPoints(rows, [3, 2, 5, 9, 11], 10, 2);
  assert.deepEqual(points.map((point) => [point.id, point.start, point.turns.map((turn) => turn.replyAt)]), [['p0009', 4, [5, 7, 9]], ['p0007', 2, [3, 5, 7]]]);
  assert.equal(points[0].turns[0].player, null);
  assert.equal(points[0].turns[1].player, 'player 3');
  assert.equal(actingPoints(rows, [3, 5], 1, 2).length, 1);
});

test('85 C3: points from several chats carry their chat, ids stay unique, picks alternate chats, each chat latest first', () => {
  const points = multiChatPoints([{ key: 'c1', rows: chat(6), acts: [3, 5, 9] }, { key: 'c2', rows: chat(4), acts: [1, 5] }], 4, 0);
  assert.deepEqual(points.map((point) => [point.id, point.chat, point.start]), [['c1-p0009', 'c1', 8], ['c1-p0005', 'c1', 4], ['c2-p0005', 'c2', 4], ['c2-p0001', 'c2', 0]]);
  assert.equal(new Set(points.map((point) => point.id)).size, points.length);
  assert.equal(multiChatPoints([{ key: 'c1', rows: chat(6), acts: [3, 5, 9] }, { key: 'c2', rows: chat(4), acts: [1, 5] }], 10, 0).length, 5);
});

test('85 C3: the acting-point minimum is the sum across chats; an uncounted feature stays short', () => {
  const report = (count: number) => ({ features: { removalHold: { count } } });
  assert.deepEqual(summedActs(['removalHold'], [report(17), report(13), report(6)]), { counts: { removalHold: 36 }, short: [] });
  assert.deepEqual(summedActs(['removalHold'], [report(17)]).short, ['removalHold']);
  assert.deepEqual(summedActs(['placeBreaks'], [report(30)]).short, ['placeBreaks']);
});
