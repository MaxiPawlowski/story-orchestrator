import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePick, participation, renderParticipation } from './participation.mts';

const user = { is_user: true, name: 'P', mes: 'go' };
const say = (name: string, extra: Record<string, unknown> = {}) => ({ is_user: false, name, mes: 'line', extra });
const talk = (summary: string, checkpointId = 'cp') => ({ kind: 'talk', summary, detail: { checkpointId } });

test('replies, rounds and silences per member', () => {
  const chat = [{ chat_metadata: {} }, say('A'), user, say('A'), say('B'), user, say('A'), user, say('A'), user, say('B')];
  const report = participation(chat);
  assert.equal(report.rounds, 4);
  assert.equal(report.replies, 5);
  const a = report.members.find((m) => m.name === 'A')!;
  const b = report.members.find((m) => m.name === 'B')!;
  assert.deepEqual([a.replies, a.roundsSpoken, a.roundsSince, a.longestSilence, a.currentSilence], [3, 3, 4, 1, 1]);
  assert.deepEqual([b.replies, b.roundsSpoken, b.roundsSince, b.longestSilence, b.currentSilence], [2, 2, 4, 2, 0]);
  assert.equal(report.members[0].name, 'A');
});

test('system rows, own rows and empty replies are not replies', () => {
  const chat = [user, say('A'), { is_user: false, is_system: true, name: 'A', mes: 'note' }, say('A', { so_row: 'note' }), { is_user: false, name: 'A', mes: '  ' }];
  assert.equal(participation(chat).replies, 1);
});

test('picks by source, silence picks and checkpoints from talk rows', () => {
  const rows = [talk('A speaks (judge)'), talk('A speaks (rules)', 'cp2'), talk('silence speaks (judge)'), talk('B speaks (mention)'), { kind: 'boundary', summary: 'A speaks (judge)' }];
  const report = participation([user, say('A')], rows);
  assert.deepEqual(report.members.find((m) => m.name === 'A')!.picks, { judge: 1, rules: 1 });
  assert.deepEqual(report.silencePicks, { judge: 1 });
  assert.deepEqual(report.checkpoints, { cp: { A: 1, B: 1 }, cp2: { A: 1 } });
  assert.equal(report.members.find((m) => m.name === 'B')!.replies, 0);
});

test('quiet and dominant flags', () => {
  const chat: Array<Record<string, unknown>> = [user, say('Q')];
  for (let i = 0; i < 24; i += 1) chat.push(user, say('D'), say('D'), say('E'));
  const report = participation(chat);
  assert.ok(report.flags.some((flag) => flag.startsWith('quiet: Q')));
  assert.ok(report.flags.some((flag) => flag.startsWith('dominant: D')));
  assert.ok(!report.flags.some((flag) => flag.includes(' E ')));
});

test('parsePick and render', () => {
  assert.deepEqual(parsePick('Two Words speaks (director)'), { name: 'Two Words', source: 'director' });
  assert.equal(parsePick('nothing'), null);
  assert.match(renderParticipation(null), /No chat file/);
  assert.match(renderParticipation(participation([user, say('A')], [talk('A speaks (judge)')])), /\| A \| 1 \|/);
});
