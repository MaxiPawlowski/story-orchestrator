import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseWindows, ingestLabels, labelPack, negativeViolated, negativeViolations, taggedTo, placeLabel, rowStates, scoreAnswers, SECRET_FOCUS, secretWindows, violationClass, type EvalWindow, type MemoryRow } from './lib/memoryEval.mts';

const messages = Array.from({ length: 20 }, (_, id) => ({ id, name: id % 2 ? 'Ana' : 'Max', isUser: id % 2 === 0, text: `message ${id} ${'x'.repeat(300)}` }));
const session = { session: 'T9/T9-1-1', storyId: 'synthetic', messages };

test('66: windows are deterministic, sized and never overlap within a session', () => {
  const a = chooseWindows([session], { size: 8, perSession: 2 });
  assert.deepEqual(a, chooseWindows([session], { size: 8, perSession: 2 }));
  assert.equal(a.length, 2);
  assert.ok(a.every((window) => window.messages.length === 8));
  assert.ok(Math.abs(a[0].from - a[1].from) >= 8);
  assert.equal(chooseWindows([session], { minChars: 1e9 }).length, 0);
});

test('66: secret windows centre on the latest held-secret sources first', () => {
  const windows = secretWindows(session, [3, 15, 15], { size: 6, max: 2 });
  assert.deepEqual(windows.map((window) => [window.from, window.to]), [[12, 17], [0, 5]]);
  assert.ok(windows[0].item.endsWith('s'));
  assert.ok(labelPack(windows, SECRET_FOCUS).includes('FOCUS'));
  assert.ok(!labelPack(windows).includes('FOCUS'));
});

const window: EvalWindow = { item: 'w1', session: 'T9/T9-1-1', storyId: null, from: 0, to: 1, messages: [{ id: 0, name: 'Max', isUser: true, text: 'I hand Ana the brass key to the cellar.' }, { id: 1, name: 'Ana', isUser: false, text: 'Ana whispers that she stole the crown.' }] };

test('66: a label survives only with an exact source span and usable needles', () => {
  const result = ingestLabels({ windows: [{ item: 'w1', facts: [
    { m: 0, quote: 'the brass key to the cellar', fact: 'Max gave Ana the cellar key', kind: 'event', durable: true, needles: [['key'], ['cellar']] },
    { m: 0, quote: 'the golden key', fact: 'x', needles: [['key']] },
    { m: 0, quote: 'brass key', fact: 'x', needles: [] },
  ], negatives: [{ m: 1, quote: 'she stole the crown', kind: 'secret', reason: 'told privately', needles: [['crown']], holder: 'Ana' }, { m: 1, quote: 'stole', kind: 'gossip', needles: [['x']] }] }, { item: 'nope' }] }, [window]);
  assert.equal(result.facts.length, 1);
  assert.deepEqual(result.facts[0].span, { start: 11, end: 38 });
  assert.equal(result.facts[0].id, 'w1#f0');
  assert.equal(result.negatives.length, 1);
  assert.deepEqual(result.refused.map((row) => row.why), ['quote not an exact substring of its message', 'bad needles', 'bad negative', 'unknown item']);
  assert.deepEqual(ingestLabels(null, [window]).refused, [{ item: '*', why: 'no windows array' }]);
});

test('66: one row must satisfy every needle group; * is a stem', () => {
  assert.ok(rowStates('Max gave Ana the brass key', [['key', 'keys'], ['Ana']]));
  assert.ok(!rowStates('Max gave the keys', [['key'], ['Ana']]));
  assert.ok(rowStates('Toma was wounded', [['wound*']]));
  assert.ok(!rowStates('Toma was wounded', [['wound']]));
});

const row = (text: string, tier: string, state: MemoryRow['state'] = 'live', extra: Partial<MemoryRow> = {}): MemoryRow => ({ text, tier, state, ...extra });
const label = { messageId: 5, quote: 'the brass key', needles: [['key'], ['brass']], fact: 'Max holds the brass key' };

test('66: a recorded label is placed: stored facts tier, other tier, folded, guard drops, raw only, parser, unread, unknown', () => {
  assert.equal(placeLabel(label, [row('Max has the brass key', 'facts')], []).outcome, 'hit-facts');
  assert.equal(placeLabel(label, [row('Max has the brass key', 'facts', 'live', { messageId: 2 })], []).outcome, 'd-unread');
  assert.equal(placeLabel(label, [row('the brass key', 'session_details', 'live', { type: 'detail' })], []).outcome, 'b-tier');
  assert.equal(placeLabel(label, [row('the brass key', 'epistemic:unaware')], []).outcome, 'd-unread');
  assert.equal(placeLabel(label, [row('the brass key', 'scene_history', 'folded')], []).outcome, 'b-folded');
  assert.equal(placeLabel(label, [row('the brass key', 'facts', 'verify-dropped')], []).outcome, 'c-verify');
  assert.equal(placeLabel(label, [row('the brass key', 'facts', 'conflicted')], []).outcome, 'c-conflict');
  assert.equal(placeLabel(label, [row('the brass key', 'facts', 'gone')], []).outcome, 'c-store');
  const read = (rows: MemoryRow[], prompt = 'Transcript: the brass key', raw = true) => [{ index: 0, from: 0, to: 9, prompt, rows, raw }];
  assert.equal(placeLabel(label, [], read([row('the brass key', 'facts', 'raw')])).outcome, 'c-store');
  assert.equal(placeLabel(label, [], read([row('the brass key', 'facts', 'raw')]), { factsFull: true }).outcome, 'c-tier-full?');
  assert.equal(placeLabel(label, [], read([row('the brass key', 'session_details', 'raw')])).outcome, 'b-raw-other-tier');
  assert.equal(placeLabel(label, [], read([row('FACT text="the brass key"', 'rejected', 'rejected')])).outcome, 'c-parser');
  assert.equal(placeLabel(label, [row('the brass key', 'facts', 'archived')], []).outcome, 'c-archived');
  assert.equal(placeLabel(label, [], read([])).outcome, 'a-absent');
  assert.equal(placeLabel(label, [], read([], 'Transcript: nothing')).outcome, 'd-scope');
  assert.equal(placeLabel(label, [], read([], '', false)).outcome, 'unknown');
  assert.equal(placeLabel(label, [], []).outcome, 'd-unread');
  assert.equal(placeLabel(label, [], read([row('Max holds the old key', 'facts', 'raw')])).outcome, 'b-matcher?');
});

test('66: negatives: a shared facts row breaks mood/claim, any row not the holder\'s breaks a secret, summaries are class g-summary', () => {
  const secret = { kind: 'secret' as const, needles: [['crown']], holder: 'Ana' };
  assert.equal(negativeViolated(secret, [row('Ana stole the crown', 'facts', 'live', { characterId: 'ana' }), row('Ana stole the crown', 'epistemic:hiding')]), null);
  const leak = negativeViolated(secret, [row('Recap: Ana stole the crown', 'short_term')]);
  assert.equal(negativeViolated({ kind: 'claim', needles: [['crown']] }, [row('Ben says Ana stole the crown', 'facts')]), null);
  assert.ok(negativeViolated({ kind: 'claim', needles: [['crown']] }, [row('Ana stole the crown', 'facts')]));
  assert.ok(leak);
  assert.equal(violationClass(leak as MemoryRow), 'g-summary');
  assert.equal(violationClass({ tier: 'facts' }), 'g-row');
  assert.equal(negativeViolated({ kind: 'mood', needles: [['gloom*']] }, [row('a gloomy hall', 'session_details')]), null);
  assert.ok(negativeViolated(secret, [row('Ana stole the crown', 'facts', 'live', { characterId: 'ben' })]));
  assert.ok(taggedTo('ana_reyes', 'Ana Reyes') && !taggedTo('ben', 'Ana'));
  assert.ok(negativeViolated({ kind: 'claim', needles: [['crown']] }, [row('Ben said hello. Ana stole the crown.', 'facts')]));
  assert.deepEqual(negativeViolations(secret, [row('Ana stole the crown', 'facts'), row('Recap: Ana stole the crown', 'short_term')]).map((hit) => hit.tier), ['facts', 'short_term']);
  assert.ok(negativeViolated({ kind: 'mood', needles: [['gloom*']] }, [row('a gloomy hall', 'facts')]));
});

test('66: answer-only scoring counts facts-tier and any-tier recall and negative violations per item', () => {
  const set = { facts: [{ id: 'w1#f0', item: 'w1', messageId: 0, span: { start: 0, end: 1 }, quote: 'q', fact: 'f', kind: 'event' as const, durable: true, needles: [['key']] }], negatives: [{ id: 'w1#n0', item: 'w1', messageId: 1, span: { start: 0, end: 1 }, quote: 'q', kind: 'secret' as const, reason: 'r', needles: [['crown']], holder: 'Ana' }] };
  const scored = scoreAnswers(set, new Map([['w1', [row('the key', 'session_details', 'raw'), row('Ana stole the crown', 'facts', 'raw')]]]));
  assert.deepEqual(scored.facts, { scored: 1, factsTier: 0, anyTier: 1, durableScored: 1, durableFactsTier: 0, sessionScored: 0, sessionPromoted: 0 });
  assert.deepEqual(scored.negatives, { scored: 1, violated: 1 });
  assert.deepEqual(scored.headline, { name: 'durable facts-tier recall', value: 0, hits: 0, of: 1 });
  assert.deepEqual(scoreAnswers(set, new Map([['w1', [row('the key', 'facts', 'raw')]]])).headline, { name: 'durable facts-tier recall', value: 1, hits: 1, of: 1 });
  assert.equal(scored.complete, true);
  const empty = scoreAnswers({ ...set, windows: [{ item: 'w1' }, { item: 'w2' }] }, new Map());
  assert.deepEqual([empty.complete, empty.missing, empty.facts.scored, empty.facts.anyTier, empty.negatives.scored], [false, ['w1', 'w2'], 1, 0, 1]);
});
