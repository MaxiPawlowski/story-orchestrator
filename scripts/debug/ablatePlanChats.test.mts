import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { testTempDir } from '../lib/testTemp.mjs';
import { sha } from './lib/ablation.mts';
import { backupFileOf, chatOfPoint, contextOfPlan, planCommand, rowsOfPoint, type Plan, type PlanRows } from './so-ablate.mts';

const chatText = (name: string, turns: number) => [JSON.stringify({ chat_metadata: { name } }), ...Array.from({ length: turns }, (_, turn) => [
  JSON.stringify({ is_user: true, name: 'P', mes: `${name} player ${turn}` }),
  JSON.stringify({ is_user: false, name: 'Ari', mes: `${name} reply ${turn}` }),
]).flat()].join('\n');

async function corpus(dir: string, name: string, turns: number, messages: number[]) {
  const text = chatText(name, turns);
  const chatFile = join(dir, `${name}.jsonl`);
  await writeFile(chatFile, text, 'utf-8');
  const actsFile = join(dir, `${name}-acts.json`);
  await writeFile(actsFile, JSON.stringify({ format: 'so-ablate-acts/1', chat: { source: chatFile, chatId: name, rows: turns * 2, sha: sha(text) }, features: { removalHold: { feature: 'removalHold', messages, count: messages.length, decision: messages.length >= 24 ? 'run' : 'too-rare' } } }), 'utf-8');
  return { chatFile, actsFile };
}

const odd = (from: number, count: number) => Array.from({ length: count }, (_, at) => from + at * 2);

test('85 C3: plan --acts across chats sums the counts, keys each point to its chat and keeps rows per chat', async () => {
  const dir = await testTempDir('so-ablate-chats-');
  const a = await corpus(dir, 'alpha', 20, odd(1, 17));
  const b = await corpus(dir, 'beta', 16, odd(1, 13));
  const out = join(dir, 'plan');
  const plan = await planCommand(['--chat', a.chatFile, '--chat', b.chatFile, '--acts', b.actsFile, '--acts', a.actsFile, '--features', 'removalHold', '--points', '24', '--seeds', '1,2', '--group', 'g1'], out);
  assert.deepEqual(plan.chats?.map((chat) => [chat.key, chat.chatId, chat.groupId]), [['c1', 'alpha', 'g1'], ['c2', 'beta', 'g1']]);
  assert.equal(plan.points.length, 24);
  assert.equal(plan.acts?.counts.removalHold, 30);
  assert.ok(plan.points.every((point) => point.id.startsWith(`${point.chat}-p`)));
  assert.equal(new Set(plan.points.map((point) => point.id)).size, 24);
  assert.deepEqual([...new Set(plan.points.map((point) => point.chat))], ['c1', 'c2']);
  assert.equal(plan.schedule.length, 24 * 2 * 2);
  const rows = JSON.parse(await readFile(join(out, 'rows.json'), 'utf-8')) as PlanRows;
  const last = plan.points.find((point) => point.chat === 'c2')!;
  assert.equal(chatOfPoint(plan, last).chatId, 'beta');
  assert.equal(rowsOfPoint(rows, last)[last.start].mes, `beta player ${last.start / 2}`);
  assert.match(contextOfPlan(plan, rows)(last.id).map((line) => JSON.stringify(line)).join(' '), /beta/);
  assert.equal(backupFileOf(plan, plan.chats![1]), 'backup-c2.json');
  assert.equal(backupFileOf({}, plan.chat), 'backup.json');
});

test('85 C3: one chat below the minimum is still refused; several chats need one matching --acts each', async () => {
  const dir = await testTempDir('so-ablate-chats-');
  const a = await corpus(dir, 'alpha', 20, odd(1, 17));
  const b = await corpus(dir, 'beta', 16, odd(1, 13));
  await assert.rejects(planCommand(['--chat', a.chatFile, '--acts', a.actsFile, '--features', 'removalHold'], join(dir, 'one')), /removalHold 17/);
  await assert.rejects(planCommand(['--chat', a.chatFile, '--chat', b.chatFile, '--acts', a.actsFile, '--features', 'removalHold'], join(dir, 'two')), /need one --acts each/);
  await assert.rejects(planCommand(['--chat', a.chatFile, '--chat', b.chatFile, '--acts', a.actsFile, '--acts', a.actsFile, '--features', 'removalHold'], join(dir, 'three')), /alpha\.jsonl: 2 --acts/);
  await assert.rejects(planCommand(['--chat', a.chatFile, '--chat', b.chatFile, '--features', 'removalHold'], join(dir, 'four')), /need one --acts each/);
});

test('85 C3: a single-chat plan keeps unprefixed ids, rows as a list and no chats list', async () => {
  const dir = await testTempDir('so-ablate-chats-');
  const a = await corpus(dir, 'alpha', 30, odd(1, 25));
  const plan: Plan = await planCommand(['--chat', a.chatFile, '--acts', a.actsFile, '--features', 'removalHold', '--points', '24'], join(dir, 'single'));
  assert.equal(plan.chats, undefined);
  assert.ok(plan.points.every((point) => /^p\d{4}$/.test(point.id) && point.chat === undefined));
  assert.ok(Array.isArray(JSON.parse(await readFile(join(dir, 'single', 'rows.json'), 'utf-8'))));
});
