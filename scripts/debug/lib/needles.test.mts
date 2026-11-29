import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkCorpus, cloze, loadCorpus, probeText, renderSuite, scoreProbe, scoreSuite, type NeedleCorpus, type ProbeRecord } from './needles.mts';
import { testTempDirSync } from '../../lib/testTemp.mjs';

const corpus: NeedleCorpus = {
  suite: 'so-needles/1', id: 'toy', digest: 'd'.repeat(64), narrator: 'Narrator', story: {},
  turns: ['I pay the ferryman 17 silver.', 'The lantern is green.', 'We walk on.', 'We rest.'],
  needles: [
    { id: 'A', turn: 1, terms: ['17', 'seventeen'], fact: 'The ferryman was paid 17 silver.' },
    { id: 'B', turn: 2, terms: ['green'], fact: 'The lantern is green.' },
  ],
};

test('cloze masks every term as a whole word and the probe never names the needle', () => {
  assert.equal(cloze('The ferryman was paid 17 silver, 170 later.', ['17']), 'The ferryman was paid ___ silver, 170 later.');
  assert.deepEqual(checkCorpus(corpus), []);
  assert.ok(!probeText(corpus.needles[0]).includes('17 '));
});

test('check flags a needle named again after the planting turns', () => {
  const bad = { ...corpus, turns: [...corpus.turns, 'The green door.'] };
  assert.match(checkCorpus(bad).join(), /B: named again by player turn 5/);
});

const record = (arm: 'window' | 'memory', needle: string, prompt: string, reply: string, blocks: Array<{ id: string; text: string }> = []): ProbeRecord =>
  ({ arm, needle, probe: 'PROBE', prompt: `${prompt}\nPROBE`, reply, blocks, plant: corpus.turns[needle === 'A' ? 0 : 1], hiddenUpTo: arm === 'memory' ? 3 : null, error: null });

test('retrieval: the window arm credits the visible plant, the memory arm only injected blocks', () => {
  assert.equal(scoreProbe(record('window', 'A', corpus.turns[0], ''), corpus.needles[0]).where, 'plant');
  const history = scoreProbe(record('memory', 'B', 'someone said green once', 'green'), corpus.needles[1]);
  assert.deepEqual([history.where, history.retrieved, history.answered], ['history', false, true]);
  const block = scoreProbe(record('memory', 'A', 'facts: paid seventeen', '', [{ id: 'ext:facts', text: 'paid seventeen' }]), corpus.needles[0]);
  assert.deepEqual([block.where, block.retrieved, block.blocks], ['blocks', true, ['ext:facts']]);
  assert.equal(scoreProbe(record('memory', 'A', 'nothing', '170 coins'), corpus.needles[0]).answered, false);
});

test('suite score: rates over all needles, floors apply by lane kind', () => {
  const records = [
    record('window', 'A', corpus.turns[0], 'It was 17.'),
    record('window', 'B', corpus.turns[1], 'Blue.'),
    record('memory', 'A', 'x', '', [{ id: 'ext:facts', text: 'seventeen' }]),
    record('memory', 'B', 'x', ''),
  ];
  const noModel = scoreSuite(corpus, records, { model: false });
  const window = noModel.arms.find((arm) => arm.arm === 'window')!;
  assert.deepEqual([window.retrieval, window.answer], [1, null]);
  assert.equal(noModel.arms.find((arm) => arm.arm === 'memory')!.retrieval, 0.5);
  assert.deepEqual(noModel.floors.map((floor) => [floor.id, floor.applies, floor.pass]), [['NF1', true, true], ['NF2', false, null], ['NF3', false, null], ['NF4', false, null]]);
  const model = scoreSuite(corpus, records, { model: true });
  assert.deepEqual(model.floors.map((floor) => floor.pass), [true, false, false, false]);
  assert.match(renderSuite(model), /\| NF2 \| memory \| retrieval \| 0.67 \| 0.5 \| MISS \|/);
});

test('a lab directory loads through its three files', () => {
  const dir = testTempDirSync('needles');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'toy.story.json'), JSON.stringify({ roster: [{ name: 'Narrator' }] }));
  writeFileSync(join(dir, 'corpus.json'), JSON.stringify({ turns: corpus.turns.map((en) => ({ en })) }));
  writeFileSync(join(dir, 'needles.json'), JSON.stringify({ needles: corpus.needles.map((needle) => ({ id: needle.id, turn: needle.turn, fact: needle.fact, keyword: { en: needle.terms[0] }, accept: { en: needle.terms.slice(1) } })) }));
  const loaded = loadCorpus(dir);
  assert.equal(loaded.narrator, 'Narrator');
  assert.deepEqual(loaded.needles[0].terms, ['17', 'seventeen']);
  assert.deepEqual(checkCorpus(loaded), []);
});

test('a block holding the needle only through an earlier probe answer is stale, never retrieval', () => {
  const earlier = 'It was seventeen silver, I am sure of it.';
  const stale = scoreProbe(record('memory', 'A', 'x', '', [{ id: 'ext:short', text: `[Recent events]\n${earlier}` }]), corpus.needles[0], [earlier]);
  assert.deepEqual([stale.where, stale.retrieved, stale.stale], ['none', false, ['ext:short']]);
  const both = scoreProbe(record('memory', 'A', 'x', '', [{ id: 'ext:short', text: `${earlier}\nThe ferryman took 17.` }]), corpus.needles[0], [earlier]);
  assert.deepEqual([both.retrieved, both.stale], [true, []]);
});
