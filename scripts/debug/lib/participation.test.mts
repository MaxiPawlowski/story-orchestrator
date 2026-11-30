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

const seat = (messageId: number, eligible: string[], summary = 'A speaks (judge)') => ({ kind: 'talk', summary, messageId, detail: { checkpointId: 'cp', eligible } });

function scene(rounds: number, speakers: (round: number) => string[]) {
  const chat: Array<Record<string, unknown>> = [];
  const starts: number[] = [];
  for (let i = 0; i < rounds; i += 1) {
    starts.push(chat.length);
    chat.push(user, ...speakers(i).map((name) => say(name)));
  }
  return { chat, starts };
}

test('a member who left the scene is not quiet over rounds it was not eligible', () => {
  const { chat, starts } = scene(25, (round) => (round < 2 ? ['A', 'B'] : ['A']));
  const old = participation(chat);
  assert.ok(old.flags.some((flag) => flag.startsWith('quiet: B')));
  const rows = starts.map((start, round) => seat(start, round < 2 ? ['A', 'B'] : ['A']));
  const report = participation(chat, rows);
  const b = report.members.find((m) => m.name === 'B')!;
  assert.deepEqual([b.roundsSpoken, b.roundsSince, b.roundsAway, b.currentSilence], [2, 2, 23, 0]);
  assert.equal(report.roundsWithPresence, 25);
  assert.ok(!report.flags.some((flag) => flag.startsWith('quiet:')));
});

test('an eligible member that never speaks is listed and flagged from its first presence', () => {
  const { chat, starts } = scene(22, () => ['A']);
  const report = participation(chat, starts.map((start) => seat(start + 1, ['A', 'C'], 'silence speaks (judge)')));
  const c = report.members.find((m) => m.name === 'C')!;
  assert.deepEqual([c.replies, c.roundsSince, c.roundsAway, c.currentSilence], [0, 22, 0, 22]);
  assert.ok(report.flags.some((flag) => flag === 'quiet: C spoke in 0 of 22 rounds present'));
});

test('rounds without recorded eligibility count everyone present', () => {
  const { chat, starts } = scene(6, (round) => (round === 0 ? ['A', 'B'] : ['A']));
  const report = participation(chat, [seat(starts[2], ['A']), seat(starts[3], ['A']), { kind: 'talk', summary: 'A speaks (rules)', messageId: starts[4], detail: { checkpointId: 'cp' } }]);
  const b = report.members.find((m) => m.name === 'B')!;
  assert.deepEqual([b.roundsSince, b.roundsAway, b.longestSilence], [4, 2, 3]);
  assert.equal(report.roundsWithPresence, 2);
  assert.match(renderParticipation(report), /2 with presence recorded/);
});
