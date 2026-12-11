import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keptStreakStop, nextScriptLine, rowBoundary, turnOutcome, turnsStop } from './sessionTurns.mts';

test('the line script cycles, so 40 lines can drive a 150-boundary session', () => {
  const lines = ['a', 'b', 'c'];
  assert.deepEqual([0, 1, 2, 3, 4, 7].map((at) => nextScriptLine(lines, at)), ['a', 'b', 'c', 'a', 'b', 'b']);
});

test('turns stop at the boundary goal, not at the end of the file', () => {
  assert.equal(turnsStop({ played: 40, maxTurns: Number.POSITIVE_INFINITY, boundary: 72, untilBoundary: 150 }), null);
  assert.match(String(turnsStop({ played: 90, maxTurns: Number.POSITIVE_INFINITY, boundary: 150, untilBoundary: 150 })), /reached 150/);
  assert.match(String(turnsStop({ played: 120, maxTurns: 120, boundary: 140, untilBoundary: 150 })), /ran out before boundary 150/);
  assert.match(String(turnsStop({ played: 3, maxTurns: 3, boundary: null, untilBoundary: null })), /played 3/);
  assert.equal(turnsStop({ played: 0, maxTurns: 3, boundary: null, untilBoundary: null }), null);
});

test('43 H2: a turn row holds boundary {from,to}; --until-boundary reads its to, so the loop stops', () => {
  assert.equal(rowBoundary({ boundary: { from: 149, to: 150 } }, 149), 150);
  assert.equal(rowBoundary({ boundary: 7 }, null), 7);
  assert.equal(rowBoundary({ boundary: { from: 3, to: null } }, 3), 3);
  assert.equal(rowBoundary(null, 5), 5);
  let boundary: number | null = null;
  const rows = [{ boundary: { from: 0, to: 1 } }, { boundary: { from: 1, to: 2 } }, { boundary: { from: 2, to: 3 } }];
  let played = 0;
  for (const row of rows) {
    if (turnsStop({ played, maxTurns: Number.POSITIVE_INFINITY, boundary, untilBoundary: 2 })) break;
    played += 1;
    boundary = rowBoundary(row, boundary);
  }
  assert.equal(played, 2);
  assert.match(String(turnsStop({ played, maxTurns: Number.POSITIVE_INFINITY, boundary, untilBoundary: 2 })), /reached 2/);
});

test('85 C1: an empty reply the product kept after its own retry does not stop the loop; a harness failure does', () => {
  const keptEmpty = { kind: 'turn', ok: false, problems: ['no reply text: 1 character message(s) came back empty (17 Member, 5299 chars of reasoning)'], emptyReplies: [{ messageId: 17, speaker: 'Member', reasoningLength: 5299 }], generations: { types: ['normal', 'swipe', 'swipe'] } };
  const silence = { kind: 'turn', ok: false, problems: ['no reply: the send produced no non-empty character message (backend down, or silence under talk control)'] };
  assert.equal(turnOutcome({ kind: 'turn', ok: true, problems: [] }), 'ok');
  assert.equal(turnOutcome(keptEmpty), 'kept');
  assert.equal(turnOutcome(silence), 'kept');
  assert.equal(turnOutcome({ ok: false, problems: ['the line did not land: no player message was added to the chat'] }), 'failed');
  assert.equal(turnOutcome({ ok: false, problems: [keptEmpty.problems[0], 'the open chat changed during the turn (a -> b)'] }), 'failed');
  assert.equal(turnOutcome({ ok: false, problems: [] }), 'failed');
  assert.equal(turnOutcome(null), 'failed');
});

test('85 C1: kept turns in a row stop the loop at --max-kept (a dead backend never loops)', () => {
  assert.equal(keptStreakStop(2, 3), null);
  assert.match(String(keptStreakStop(3, 3)), /3 turn\(s\) in a row/);
});
