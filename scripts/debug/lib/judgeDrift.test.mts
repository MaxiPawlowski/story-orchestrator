import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  answerAgrees, compareItem, formatReport, goldenIndex, goldenItems, goldenReferences, loadFloors, loadGoldenCalls, raterPrompt,
  readDriftSource, readReference, reportByUse, solReferences, type DriftItem,
} from './judgeDrift.mts';

const GOLDENS = join(resolve(dirname(fileURLToPath(import.meta.url)), '../../..'), 'test', 'goldens', 'judge');

const item = (use: string, over: Partial<DriftItem> = {}): DriftItem => ({
  key: `k-${use}`, chatId: 'chat-a', storyId: 'story-a', at: '2026-11-29T00:00:00.000Z', boundary: 1, messageId: 2, use, model: 'model-x', latencyMs: 300,
  request: {
    state: { line: 'Alpha opens the gate.' },
    questions: {
      moved: { type: 'noul', instructions: 'Did the scene move?' },
      who: { type: 'choice', instructions: 'Who acts?', criteria: { alpha: 'Alpha', beta: 'Beta' } },
      level: { type: 'score', instructions: 'How tense?', criteria: ['calm', 'uneasy', 'tense'] },
    },
  },
  answers: { moved: { type: 'noul', noul: 0.8 }, who: { type: 'choice', choice: 'alpha' }, level: { type: 'score', score: 1.4 } },
  ...over,
});

test('reads a blob, an ST chat header line and a queue, and counts a journal without requests', () => {
  const sample = { ...item('scene') } as Record<string, unknown>;
  delete sample.chatId;
  delete sample.storyId;
  const blob = { chatId: 'chat-a', stories: { 'story-a': { extras: { judge: { drift: { samples: [sample], tooLarge: 2 } } } } } };
  const fromBlob = readDriftSource(JSON.stringify(blob));
  assert.equal(fromBlob.kind, 'blob');
  assert.equal(fromBlob.items[0].storyId, 'story-a');
  assert.equal(fromBlob.items[0].chatId, 'chat-a');
  assert.equal(fromBlob.tooLarge, 2);
  const chat = [JSON.stringify({ user_name: 'U', chat_metadata: { story_orchestrator: blob } }), JSON.stringify({ name: 'U', mes: 'hi' })].join('\n');
  assert.equal(readDriftSource(chat).kind, 'chat');
  assert.equal(readDriftSource(chat).items.length, 1);
  assert.equal(readDriftSource(`${JSON.stringify(item('lore'))}\n${JSON.stringify(item('scene'))}`).kind, 'queue');
  const journal = [{ kind: 'judge', detail: { use: 'scene', p: { a: 1 } } }, { kind: 'judge', detail: { use: 'lore' } }, { kind: 'status', summary: 'x' }]
    .map((row) => JSON.stringify(row)).join('\n');
  const counts = readDriftSource(journal);
  assert.equal(counts.kind, 'journal');
  assert.deepEqual(counts.journal, { rows: 2, withAnswers: 1, withRequest: 0, byUse: { scene: 1, lore: 1 } });
  assert.equal(counts.items.length, 0);
});

test('a reference agrees by type: noul at 0.5, choice by key, score within one level', () => {
  assert.equal(answerAgrees({ type: 'noul', noul: 0.8 }, true), true);
  assert.equal(answerAgrees({ type: 'noul', noul: 0.2 }, true), false);
  assert.equal(answerAgrees({ type: 'choice', choice: 'alpha' }, 'beta'), false);
  assert.equal(answerAgrees({ type: 'score', score: 1.4 }, 2), true);
  assert.equal(answerAgrees({ type: 'score', score: 0.4 }, 2), false);
  assert.equal(answerAgrees(undefined, true), null);
  assert.equal(answerAgrees({ type: 'noul', noul: 0.8 }, null), null);
});

test('reads the rater reply strictly: an unknown key or level is unreadable, never a disagreement', () => {
  const questions = item('scene').request.questions;
  assert.equal(readReference(questions.moved, 'yes'), true);
  assert.equal(readReference(questions.moved, 'maybe'), null);
  assert.equal(readReference(questions.who, 'gamma'), null);
  assert.equal(readReference(questions.level, 2), 2);
  assert.equal(readReference(questions.level, 3), null);
  const verdict = compareItem(item('scene'), solReferences(item('scene'), { moved: false, who: 'alpha', level: 'x' }), 'sol');
  assert.deepEqual([verdict.agreed, verdict.total, verdict.unreadable], [1, 2, 1]);
});

test('the rater prompt is blind and forbids sub-agents', () => {
  const prompt = raterPrompt(item('scene'));
  assert.match(prompt, /Do not spawn sub-agents/);
  assert.match(prompt, /Alpha opens the gate/);
  assert.doesNotMatch(prompt, /0\.8|1\.4/);
});

test('reports agreement per use against the calibration floor and lists a use below it', () => {
  const floors = { scene: { fixture: 'scene', floor: 0.85, calibrated: 0.97, model: 'm' } };
  const good = Array.from({ length: 5 }, (_, index) => ({ key: `g${index}`, use: 'scene', source: 'sol' as const, agreed: 3, total: 3, unreadable: 0, latencyMs: 100 }));
  const bad = Array.from({ length: 5 }, (_, index) => ({ key: `b${index}`, use: 'lore', source: 'sol' as const, agreed: 1, total: 3, unreadable: 0, latencyMs: 100 }));
  const lowScene = [{ key: 'l', use: 'scene', source: 'sol' as const, agreed: 0, total: 3, unreadable: 0, latencyMs: 100 }];
  const okReport = reportByUse(good, floors);
  assert.equal(okReport[0].verdict, 'ok');
  assert.equal(okReport[0].agreement, 1);
  assert.equal(reportByUse(bad, floors)[0].verdict, 'no-floor');
  assert.equal(reportByUse(lowScene, floors)[0].verdict, 'too-few');
  const below = reportByUse([...good.slice(0, 3), ...Array.from({ length: 4 }, (_, index) => ({ ...lowScene[0], key: `x${index}` }))], floors);
  assert.equal(below[0].verdict, 'below-floor');
  assert.match(formatReport(below).at(-1) ?? '', /BELOW FLOOR.*scene/);
  assert.equal(reportByUse([{ key: 'n', use: 'scene', source: 'none', agreed: 0, total: 0, unreadable: 0, latencyMs: 0 }], floors)[0].verdict, 'no-reference');
});

test('replays against a stored golden when the request is identical, and builds rater items from goldens', () => {
  const calls = loadGoldenCalls(GOLDENS);
  assert.ok(calls.length > 100);
  const floors = loadFloors(GOLDENS);
  assert.equal(floors.scene?.floor, 0.85);
  const built = goldenItems(calls, 'scene', 'scene', 3);
  assert.equal(built.length, 3);
  assert.deepEqual(goldenItems(calls, 'scene', 'scene', 3).map((entry) => entry.key), built.map((entry) => entry.key));
  const live: DriftItem = { ...built[0], origin: undefined, key: 'live' };
  const references = goldenReferences(live, goldenIndex(calls));
  assert.ok(references);
  const verdict = compareItem(live, references, 'golden');
  assert.equal(verdict.agreed, verdict.total);
  assert.equal(goldenReferences(item('scene'), goldenIndex(calls)), null);
});
