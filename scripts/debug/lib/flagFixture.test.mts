import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatWindow, ledgerOf, nextPlayerAfter, pickCase, playerLines, readChatText, scenarioSkeleton, slug, turnMessageId, turnPayloads } from './flagFixture.mts';
import { validateSteps } from './scenarioSchema.mts';

const blob = {
  version: 7, chatId: 'chat-a', selectedStoryId: 'story-a',
  stories: { 'story-a': { extras: { feedback: { rows: [{ kind: 'flag', turnId: 'chat-a:2:0.x' }], settings: {}, cases: [
    { id: 'case-1', turnId: 'chat-a:0:0.x', messageId: 1, note: 'first' },
    { id: 'case-2', turnId: 'chat-a:2:0.x', messageId: 3, note: 'second' },
  ] } } } },
};
const rows = [
  { is_user: true, mes: 'line one' }, { name: 'Member A', mes: 'reply one' },
  { is_user: true, mes: 'line two' }, { name: 'Member A', mes: 'reply two', swipes: ['a', 'b'], swipe_id: 1 },
  { is_user: true, mes: 'line three' },
];

test('reads the blob and rows from an ST chat jsonl and from JSON', () => {
  const jsonl = [JSON.stringify({ chat_metadata: { story_orchestrator: blob } }), ...rows.map((row) => JSON.stringify(row))].join('\n');
  const fromJsonl = readChatText(jsonl);
  assert.equal(fromJsonl.chatId, 'chat-a');
  assert.equal(fromJsonl.rows.length, 5);
  const fromJson = readChatText(JSON.stringify({ chat_metadata: { story_orchestrator: blob }, chat: rows }));
  assert.equal(fromJson.rows.length, 5);
  assert.equal(ledgerOf(fromJson.blob)?.cases.length, 2);
});

test('picks the newest case, or the case of a turn', () => {
  const ledger = ledgerOf(blob);
  assert.equal(pickCase(ledger)?.id, 'case-2');
  assert.equal(pickCase(ledger, 'chat-a:0:0.x')?.id, 'case-1');
  assert.equal(pickCase(ledger, 'chat-a:9:0.x'), null);
  assert.equal(turnMessageId('chat:with:colons:2:0.x'), 2);
  assert.equal(turnMessageId('nope'), null);
});

test('windows, player lines and the turn payloads', () => {
  assert.equal(nextPlayerAfter(rows, 2), 4);
  assert.deepEqual(playerLines(rows, 2).map((line) => line.text), ['line one', 'line two']);
  assert.deepEqual(playerLines(rows, 4, 1).map((line) => line.id), [4]);
  assert.deepEqual(chatWindow(rows, 2, 3).map((row) => [row.id, row.swipes, row.swipeId]), [[2, 0, null], [3, 2, 1]]);
  const payloads = [{ chatId: 'chat-a', lastMessageId: 2 }, { chatId: 'chat-a', lastMessageId: 3 }, { chatId: 'chat-a', lastMessageId: 4 }, { chatId: 'chat-b', lastMessageId: 3 }];
  assert.equal(turnPayloads(payloads, 'chat-a', 2, 4).length, 2);
  assert.equal(slug('a/b:c'), 'a_b_c');
});

test('the scenario skeleton is valid vocabulary and ends on the flagged line', () => {
  const scenario = scenarioSkeleton({ caseId: 'case-2', note: 'second', storyId: 'story-a', checkpoint: 'cp-two', group: 'Group A', lines: playerLines(rows, 2), omitted: 0 });
  assert.deepEqual(validateSteps(scenario.steps), []);
  assert.equal(scenario.model, 'any');
  assert.equal(scenario.requires.group, 'Group A');
  const sends = scenario.steps.filter((step: Record<string, any>) => step.send_generate);
  assert.equal(sends.at(-1).send_generate.text, 'line two');
  assert.equal(sends.at(-1).send_generate.expectReply, true);
});
