import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupe, loadProse, repairCorpus, repliesOfChat, scoreCorpus, summariesOfMetadata } from './proseCorpus.mts';

const HEAD = JSON.stringify({
  chat_metadata: {
    story_orchestrator: {
      stories: {
        s1: {
          extras: {
            memory: {
              entries: [{ tier: 'scene_history', text: 'Her heart pounded as the gate fell.' }, { tier: 'facts', text: 'Not counted.' }],
              arcs: [{ summary: 'The search ended.' }, { title: 'no summary' }],
              chapters: [{ summary: 'A long road.', short: 'Road.' }],
              canon: { text: 'It was not luck, but planning.' },
              chronicle: { eras: [{ text: 'The first age.' }] },
            },
          },
        },
      },
    },
  },
});

const LINES = [
  HEAD,
  JSON.stringify({ name: 'P', is_user: true, mes: 'I open the gate slowly now.' }),
  JSON.stringify({ name: 'M', is_user: false, mes: 'You open the gate slowly now. Her gaze follows.' }),
  JSON.stringify({ name: 'Sys', is_system: true, mes: 'note' }),
  JSON.stringify({ name: 'M', is_user: false, mes: 'You open the gate slowly now. Her gaze follows.' }),
  'not json',
];

test('replies carry the player line before them; system rows and the header are skipped', () => {
  const replies = repliesOfChat('c', LINES);
  assert.equal(replies.length, 2);
  assert.equal(replies[0].player, 'I open the gate slowly now.');
});

test('summaries come from scene_history entries, arcs, chapter summary and short, canon and eras', () => {
  const kinds = summariesOfMetadata(HEAD).map((summary) => summary.kind);
  assert.deepEqual(kinds, ['scene', 'arc', 'chapter', 'chapter', 'canon', 'era']);
  assert.deepEqual(summariesOfMetadata('{"chat_metadata":{}}'), []);
  assert.deepEqual(summariesOfMetadata('broken'), []);
});

test('the corpus score dedupes and counts families in replies and summaries through the bundled module', async () => {
  const corpus = dedupe({ chats: 1, replies: repliesOfChat('c', LINES), summaries: summariesOfMetadata(HEAD) });
  assert.equal(corpus.replies.length, 1);
  const score = scoreCorpus(await loadProse(), corpus);
  assert.equal(score.replies.texts, 1);
  assert.equal(score.replies.totals.gaze, 1);
  assert.equal(score.replies.totals['player-echo'], 2);
  assert.equal(score.summaries.scene.totals['heartbeat-breath'], 1);
  assert.equal(score.summaries.canon.totals.contrast, 1);
  assert.equal(score.allSummaries.texts, 6);
  assert.deepEqual(score.top.replies, ['gaze']);
});

test('the repair score counts gaze and dash before and after the 59 D2 repairs, never text', async () => {
  const corpus = { chats: 1, summaries: [], replies: [
    { chat: 'c', player: null, text: '*She sets the cup down by the window, her gaze fixed on the door. The hall is cold—colder than the yard. A bell rings—once.*' },
    { chat: 'c', player: null, text: '*He nods.*' },
  ] };
  const score = repairCorpus(await loadProse(), corpus);
  assert.equal(score.replies, 2);
  assert.equal(score.changed, 1);
  assert.deepEqual([score.before.gaze.total, score.after.gaze.total], [1, 0]);
  assert.deepEqual([score.before.dash.total, score.after.dash.total], [2, 1]);
  assert.ok(!JSON.stringify(score).includes('cup'));
});
