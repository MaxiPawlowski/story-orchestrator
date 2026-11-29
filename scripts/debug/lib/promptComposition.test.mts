import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockUse, placedIn, classifyKey, compositionOf, compositionReport, contentTerms, registryLabels, renderComposition, type PayloadRow } from './promptComposition.mts';

const labels = registryLabels();

test('the registry parse finds every injection key with its label', () => {
  assert.ok(labels.size >= 19, `parsed ${labels.size}`);
  assert.equal(labels.get('story_orchestrator_memory_facts'), 'Memory — established facts');
  assert.equal(classifyKey('story_orchestrator_ledger', labels).kind, 'story');
  assert.equal(classifyKey('1_memory', labels).label, 'ST Summarize');
  assert.equal(classifyKey('something_else', labels).kind, 'other');
});

const facts = 'The ferryman owes the blacksmith seventeen silver.';
const lore = 'Harbourtown sits beneath crimson cliffs.';
const row = (index: number, history: string, tokens: any = null): PayloadRow => ({
  index,
  chatId: 'c1',
  parsedBody: { prompt: `SYSTEM\n${facts}\n${lore}\n${history}` },
  composition: {
    ext: [{ key: 'story_orchestrator_memory_facts', value: facts }, { key: 'customDepthWI_4_0', value: lore }, { key: 'story_orchestrator_pacing', value: 'withheld pacing text' }],
    wi: [{ world: 'Story Book', uid: 1, content: lore }],
    storyBooks: ['Story Book'],
    mirrorBook: 'Mirror',
    tokens,
  },
});

test('a composition splits blocks, skips WI depth keys, flags blocks not in the prompt and keeps the rest', () => {
  const composition = compositionOf(row(0, 'chat history line'), labels)!;
  const ids = composition.blocks.map((block) => block.id);
  assert.deepEqual(ids, ['ext:story_orchestrator_memory_facts', 'ext:story_orchestrator_pacing', 'wi:story', 'rest']);
  assert.equal(composition.blocks.find((block) => block.id === 'ext:story_orchestrator_pacing')!.inPrompt, false);
  assert.equal(composition.total.estimate, true);
  const placed = composition.blocks.filter((block) => block.inPrompt !== false).reduce((sum, block) => sum + block.chars, 0);
  assert.equal(placed, composition.total.chars);
});

test('served token counts are used when the capture counted them', () => {
  const composition = compositionOf(row(0, 'x', { ext: [12, 5, 4], wi: [9], total: 40, method: 'st-getTokenCountAsync', estimate: false }), labels)!;
  assert.equal(composition.total.tokens, 40);
  assert.equal(composition.blocks.find((block) => block.id === 'ext:story_orchestrator_memory_facts')!.tokens, 12);
  assert.equal(composition.blocks.find((block) => block.id === 'rest')!.tokens, 40 - 12 - 9);
});

test('precision: a block is used when the reply names its exclusive terms, unattributable when none are exclusive', () => {
  const prompt = `${facts}\nThe ferryman waits.`;
  assert.equal(blockUse({ id: 'f', text: facts, inPrompt: true }, prompt, 'The blacksmith counts seventeen coins.').verdict, 'used');
  assert.equal(blockUse({ id: 'f', text: facts, inPrompt: true }, prompt, 'The ferryman waits.').verdict, 'unused');
  assert.equal(blockUse({ id: 'f', text: 'The ferryman.', inPrompt: true }, `${facts}\nThe ferryman.`, 'x').verdict, 'unattributable');
  assert.equal(blockUse({ id: 'f', text: facts, inPrompt: false }, prompt, 'seventeen').verdict, 'absent');
  assert.ok(!contentTerms('the with about').length);
});

test('the report joins replies, measures share and growth over thirds', () => {
  const rows: PayloadRow[] = [];
  for (let i = 0; i < 6; i += 1) rows.push(row(i, 'history '.repeat(10 * (i + 1))));
  rows.push({ kind: 'reply', forIndex: 5, text: 'The blacksmith wants seventeen silver.' });
  const report = compositionReport(rows, labels);
  assert.equal(report.overall.generations, 6);
  assert.equal(report.replies, 1);
  const rest = report.overall.blocks.find((block) => block.id === 'rest')!;
  assert.ok(rest.growth! > 0);
  const memory = report.overall.blocks.find((block) => block.id === 'ext:story_orchestrator_memory_facts')!;
  assert.equal(memory.growth, 0);
  assert.equal(memory.used, 1);
  assert.equal(memory.precision, 1);
  assert.match(renderComposition(report), /Memory — established facts/);
  assert.match(renderComposition(compositionReport([], labels)), /no loud generation/);
});

test('a block whose lines were macro-expanded still counts as placed by its line heads', () => {
  const block = 'Objective: play the heir of the house through the week of the ball, {{user}} decides.'+String.fromCharCode(10)+'Second guidance line that stays exactly as written.';
  const prompt = 'SYS'+String.fromCharCode(10)+'Objective: play the heir of the house through the week of the ball, Ana decides.'+String.fromCharCode(10)+'Second guidance line that stays exactly as written.';
  assert.equal(placedIn(block, prompt), true);
  assert.equal(placedIn(block, 'unrelated'), false);
});
