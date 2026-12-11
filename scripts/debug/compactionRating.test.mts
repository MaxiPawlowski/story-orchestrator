import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armPrompts, buildPairs, packLeaks, parseJudge, parsePrompt, stability, verdict, type Judged } from './lib/compactionRating.mts';
import { promptOpensThought, splitReasoning } from './so-compaction-rating.mts';

const turn = (role: string, text: string) => `<|turn>${role}\n${text}<turn|>\n`;
const promptOf = (messages: number, extra = '') =>
  turn('system', 'head card') + Array.from({ length: messages }, (_, index) => turn('model', `Ash: line ${index} ${'w '.repeat(60)}`)).join('') + extra + turn('system', '[note]') + '<|turn>model\nAsh:';

test('parsePrompt keeps the head, the body turns and the open tail', () => {
  const parsed = parsePrompt(promptOf(3));
  assert.equal(parsed.head.length, 1);
  assert.equal(parsed.body.length, 4);
  assert.equal(parsed.tail, '<|turn>model\nAsh:');
});

test('the compact arm drops a leading history chunk; the trim arm drops only what does not fit', () => {
  const built = armPrompts(promptOf(120), 2000, 2);
  assert.ok(built.cutId !== null && built.cutId > 0);
  assert.ok(built.compact.length < built.trim.length);
  assert.ok(built.compact.startsWith(turn('system', 'head card')));
  assert.ok(built.compact.endsWith('<|turn>model\nAsh:'));
  assert.ok(built.compact.includes('[note]') && built.trim.includes('[note]'));
  assert.equal(armPrompts(promptOf(5), 2000, 2).cutId, null);
});

test('compaction keeps the prompt start stable across growing turns where trimming moves it', () => {
  const trim: string[] = [];
  const compact: string[] = [];
  for (let length = 100; length < 120; length += 1) {
    const built = armPrompts(promptOf(length), 2000, 2);
    trim.push(built.trim);
    compact.push(built.compact);
  }
  assert.ok(stability([compact], 'compact').trunkMoves < stability([trim], 'trim').trunkMoves);
});

test('the pack is blind and the verdict reads the sealed key', () => {
  const replies = { trim: { text: 'one' }, compact: { text: 'two' } };
  const { pairs, key } = buildPairs('s', Array.from({ length: 30 }, (_, index) => ({ id: `p${index}`, prompt: promptOf(4), replies })));
  assert.deepEqual(packLeaks(pairs), []);
  const judged: Record<string, Judged> = {};
  for (const pair of pairs) {
    const compactLetter = key.pairs[pair.id].A === 'compact' ? 'A' : 'B';
    const flat = { continuity: 4, voice: 4, scene: 4, agency: 4, overall: 4 };
    judged[pair.id] = { scores: { A: flat, B: flat }, prefer: compactLetter };
  }
  const result = verdict(judged, key);
  assert.equal(result.pairs, 30);
  assert.equal(result.compactPreferredOrTied, 30);
  assert.equal(result.pass, true);
  assert.equal(verdict({}, key).pass, false);
});

test('parseJudge refuses an out-of-range score and splitReasoning keeps the thought out of the reply', () => {
  assert.ok('problem' in parseJudge('{"A":{"continuity":9}}'));
  const flat = '{"continuity":3,"voice":3,"scene":3,"agency":3,"overall":3}';
  assert.equal((parseJudge(`x {"A":${flat},"B":${flat},"prefer":"tie"}`) as Judged).prefer, 'tie');
  assert.deepEqual(splitReasoning('<|channel>thought\nhm<channel|>Hello'), { text: 'Hello', reasoning: '<|channel>thought\nhm<channel|>' });
});

test('85 C2: a prompt ending in the opening thought tag leaves the thought body and its close in the reply; split after the close', () => {
  const prompt = '<|turn>user\nhi<turn|>\n<|turn>model\n<|channel>thought\n';
  assert.equal(promptOpensThought(prompt), true);
  assert.equal(promptOpensThought('<|channel>thought\nx<channel|>done'), false);
  assert.deepEqual(splitReasoning('weighing it<channel|>Hello there', true), { text: 'Hello there', reasoning: 'weighing it<channel|>' });
  assert.deepEqual(splitReasoning('still thinking, never closed', true), { text: '', reasoning: 'still thinking, never closed' });
  assert.deepEqual(splitReasoning('Hello there', false), { text: 'Hello there', reasoning: null });
});

test('85 C2: the pack guard ignores the ordinary word arm in shared context and still refuses real arm tokens', () => {
  const replies = { trim: { text: 'one' }, compact: { text: 'two' } };
  const { pairs } = buildPairs('s', [{ id: 'p0', prompt: promptOf(4), replies }]);
  const ordinary = [{ ...pairs[0], context: [{ who: 'Member', text: 'She took his arm and helped trim the sail; they packed it compact.' }] }];
  assert.deepEqual(packLeaks(ordinary), []);
  assert.deepEqual(packLeaks([{ ...pairs[0], replies: { A: { text: 'arm: trim' }, B: { text: 'x' } } }]), ['arm label']);
  assert.deepEqual(packLeaks([{ ...pairs[0], replies: { A: { text: 'the compact arm' }, B: { text: 'x' } } }]), ['arm label']);
  assert.deepEqual(packLeaks([{ ...pairs[0], context: [{ who: 'system', text: '[Earlier chapters, compaction summary]' }] }]), ['compaction']);
  assert.deepEqual(packLeaks([{ ...pairs[0], id: 'p0-trim' }]), ['p0-trim: the id names an arm']);
  assert.deepEqual(packLeaks([{ ...pairs[0], arm: 'trim' } as any]), ['p0: fields beyond the blind shape (arm)']);
  assert.deepEqual(packLeaks([{ ...pairs[0], replies: { A: { text: 'x', arm: 'trim' }, B: { text: 'y' } } } as any]), ['p0: fields beyond the blind shape (A.arm)']);
});

test('v3.0 41 A1: real counts split a tokenized prompt at each turn start, and the fit trims nothing a real-token cut already made room for', async () => {
  const { chunkCounts, realCountsOf, stTrims, parsePrompt: parse } = await import('./lib/compactionRating.mts');
  assert.deepEqual(chunkCounts([2, 105, 9, 106, 105, 7, 7, 106, 105, 4]), [1, 3, 4, 2]);
  const prompt = turn('system', 'head') + turn('user', 'Ash: hi') + '<|turn>model\n';
  const counts = realCountsOf(prompt, [2, 105, 1, 1, 106, 105, 5, 5, 5, 106, 105, 4, 4]);
  assert.equal(counts?.head, 5);
  assert.equal(counts?.segments.get(parse(prompt).body[0].raw), 5);
  assert.equal(realCountsOf(prompt, [2, 105, 1]), null);
  const long = promptOf(120);
  const real = (segment: { text: string }) => Math.ceil(segment.text.trim().length / 2);
  assert.equal(stTrims(long, 2000, 2, real, 10, 5, 'real').trimmed, 0);
  assert.ok(stTrims(long, 2000, 2, real, 10, 5, 'estimate').trimmed > 0);
});
