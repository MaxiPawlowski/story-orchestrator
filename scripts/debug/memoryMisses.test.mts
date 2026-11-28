import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rawOf, reportRaws, completeRuns, detectableDifference, factsMisses, fixtureOf, intentsMisses, parseLoggedReads, readInspectedField, signTestP, wilson, type MissContext, type ParsedRead } from './lib/memoryMisses.mts';

const LOG = [
  'Model properties: x',
  'Endpoint response: {',
  '  index: 0,',
  "  content: '<|channel>thought\\n' +",
  '    `<channel|>FACT importance=2 text="Ana\'s \\"key\\"" evidence="q"\\n` +',
  "    'SCENE_NONE',",
  '  tokens: [],',
  "  prompt: 'FACT importance=<1|2|3> x\\n' +",
  '    "Transcript:\\n[1] Ana: I take the brass key.\\n",',
  '  stop: true',
  '}',
  'Endpoint response: {',
  "  content: 'BEAT: x',",
  "  prompt: 'other'",
  '}',
].join('\n');

test('66: logged reads are read from util.inspect blocks without evaluating them', () => {
  const reads = parseLoggedReads(LOG);
  assert.equal(reads.length, 2);
  assert.equal(reads[0].content, '<|channel>thought\n<channel|>FACT importance=2 text="Ana\'s "key"" evidence="q"\nSCENE_NONE');
  assert.match(reads[0].prompt, /\[1\] Ana: I take the brass key\./);
  assert.equal(readInspectedField("  content: 'a\\x41\\u0042',", 'content'), 'aAB');
  assert.equal(readInspectedField('  other: 1', 'content'), null);
});

test('66: a read maps to the one fixture whose transcript it holds, and only complete runs in order count', () => {
  const fixtures = [{ name: 'a', transcript: [{ text: 'I take the brass key.' }] }, { name: 'b', transcript: [{ text: 'The torch catches.' }] }];
  assert.equal(fixtureOf('Transcript:\n[1] Ana: I take the *brass* key.', fixtures), 'a');
  assert.equal(fixtureOf('nothing here', fixtures), null);
  const reads = ['a', 'b', 'a', 'a', 'b', 'b'].map((fixture) => ({ fixture }));
  assert.deepEqual(completeRuns(reads, ['a', 'b']).map((run) => run.map((read) => read.fixture).join('')), ['ab', 'ab']);
});

const parsed = (over: Partial<ParsedRead> = {}): ParsedRead => ({ deltas: [], factsTier: [], memory: [], arcs: [], epistemic: [], ledger: [], rejected: [], ...over });
const context = (over: Partial<ParsedRead> = {}, extra: Partial<MissContext> = {}): MissContext => ({ fixture: 'f', raw: '', parsed: parsed(over), promptTranscript: 'Transcript: the brass key and the torch', fixtureTranscript: 'the brass key and the torch', ...extra });

test('66: each facts miss is placed by where it was lost', () => {
  const spec = (needle: string) => ({ minCount: 1, mustContain: [needle] });
  assert.deepEqual(factsMisses(spec('brass key'), context({ factsTier: [{ text: 'Max took the brass key' }] })), []);
  assert.equal(factsMisses(spec('key'), context({ factsTier: [{ text: 'Max took the keys' }] }))[0].class, 'b-matcher');
  const tier = factsMisses(spec('torch'), context({ memory: [{ tier: 'session_details', type: 'detail', text: 'Bo lit the torch' }] }))[0];
  assert.equal(tier.class, 'b-tier');
  assert.equal(tier.where, 'MEMORY session_details type=detail');
  assert.equal(factsMisses(spec('torch'), context({ rejected: [{ line: 'FACT text="the torch"', reason: 'unrecognized line' }] }))[0].class, 'c-parser');
  assert.equal(factsMisses(spec('torch'), context({ deltas: [{ q: 'torch_lit', v: true, evidence: 'the torch catches' }] }))[0].class, 'a-delta-only');
  assert.equal(factsMisses(spec('torch'), context({}, { promptTranscript: 'Transcript: the brass key' }))[0].class, 'd-scope');
  assert.equal(factsMisses(spec('dragon'), context())[0].class, 'e-fixture');
  assert.equal(factsMisses(spec('torch'), context())[0].class, 'a-absent');
  assert.equal(factsMisses(spec('torch'), context({ guardDropped: [{ text: 'the torch', reason: 'addMemoryEntries discarded (facts)' }] }))[0].class, 'c-guard');
  assert.equal(factsMisses({ mustNotContain: ['gold'] }, context({ factsTier: [{ text: 'gold coins' }] }))[0].class, 'a-spurious');
  assert.deepEqual(factsMisses({ none: 'no claim' }, context()), []);
  assert.deepEqual(factsMisses({ mustContain: ['key'], modes: { key: 'prefix' } }, context({ factsTier: [{ text: 'Max took the keys' }] })), []);
  assert.deepEqual(factsMisses({ tier: 'any', minCount: 1, mustContain: ['torch'] }, context({ memory: [{ tier: 'session_details', type: 'detail', text: 'Bo lit the torch' }] })), []);
});

test('66: intents misses separate wording, attribution, tier and absence; spurious rows are counted', () => {
  const spec = { expect: [{ subject: 'Corvin', anyOf: ['guard', 'cut'] }], players: ['Max'] };
  const row = (subject: string, content: string, tag = 'intends') => ({ tag, subject, content });
  assert.deepEqual(intentsMisses(spec, context({ epistemic: [row('Corvin', 'wants his cut up front')] }), []), []);
  assert.equal(intentsMisses(spec, context({ epistemic: [row('Corvin', 'make sure the guards look away')] }), [])[0].class, 'b-matcher');
  assert.deepEqual(intentsMisses({ expect: [{ subject: 'Corvin', anyOf: ['guard'], modes: { guard: 'prefix' } }] }, context({ epistemic: [row('Corvin', 'make sure the guards look away')] }), []), []);
  const misattributed = intentsMisses(spec, context({ epistemic: [row('Max', 'his cut of the bank')] }), []);
  assert.equal(misattributed[0].class, 'a-misattributed');
  assert.equal(misattributed[1].where, 'player-attributed: his cut of the bank');
  assert.equal(intentsMisses(spec, context({ epistemic: [row('Corvin', 'rob a bank')] }), [])[0].class, 'a-other-content');
  assert.equal(intentsMisses(spec, context({ memory: [{ tier: 'session_details', text: 'Corvin wants his cut' }] }, { promptTranscript: 'cut', fixtureTranscript: 'cut' }), [])[0].class, 'b-tier');
  assert.equal(intentsMisses(spec, context({}, { promptTranscript: 'his cut', fixtureTranscript: 'his cut' }), [])[0].class, 'a-absent');
  assert.equal(intentsMisses({ expect: [] }, context({ epistemic: [row('Rhys', 'stand watch')] }), [])[0].class, 'a-spurious');
});

test('66: the suite\'s statistics: Wilson interval, detectable difference, paired sign test', () => {
  assert.deepEqual(wilson(13, 20), { low: 0.4329, high: 0.8188 });
  assert.deepEqual(wilson(0, 0), { low: 0, high: 1 });
  assert.equal(detectableDifference(0.7, 20), 0.406);
  assert.ok(detectableDifference(0.7, 140) < 0.16);
  assert.equal(signTestP(1, 0), 1);
  assert.equal(signTestP(6, 0), 0.0313);
  assert.equal(signTestP(5, 0), 0.0625);
});

test('66: live-suite results keep the raw answer and a report gives them back by fixture', () => {
  assert.deepEqual(rawOf({ rawResponse: 'FACT x' }), { raw: 'FACT x' });
  assert.deepEqual(rawOf({}), {});
  assert.deepEqual(reportRaws({ results: [{ name: 'a', raw: 'r' }, { name: 'b' }, { raw: 'x' }] }), [{ name: 'a', raw: 'r' }]);
});
