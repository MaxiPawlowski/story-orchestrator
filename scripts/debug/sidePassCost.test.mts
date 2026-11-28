import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverage, extrasValue, labelCalls, measureSession, pairPayloads, valueCounts, type SessionInput } from './lib/sidePassCost.mts';

const T0 = Date.parse('2026-11-27T22:00:00.000Z');
const iso = (s: number) => new Date(T0 + s * 1000).toISOString();
const timings = (promptN: number, cacheN: number, gpuMs: number, predN: number) => JSON.stringify({ content: 'x', timings: { prompt_n: promptN, cache_n: cacheN, prompt_ms: gpuMs / 2, predicted_ms: gpuMs / 2, predicted_n: predN } });
const request = (index: number, at: number, stream: boolean, member: string | null = null, url = '/api/backends/text-completions/generate') => ({ epoch: 'e', index, url, body: '{}', parsedBody: { stream }, draftMemberName: member, capturedAt: iso(at) });
const response = (index: number, at: number, text: string) => ({ epoch: 'e', kind: 'response', requestIndex: index, capturedAt: iso(at), text });

const input = (): SessionInput => ({
  payloads: [
    request(0, 10, false), response(0, 14, timings(900, 100, 3000, 40)),
    request(0, 10, false),
    request(1, 12, false, null, '/api/backends/text-completions/props'),
    request(2, 20, true, 'Ann'),
    request(3, 40, false), response(3, 55, timings(5000, 0, 14000, 400)),
  ],
  modelCalls: [
    { at: iso(10), role: 'inner', pass: 'inner', route: 'p', result: 'ok', ms: 4000 },
    { at: iso(40), role: 'read', pass: 'read', route: 'p', result: 'ok', ms: 15000 },
    { at: iso(60), role: 'authoring', pass: 'living', route: 'harness:opencode:x', result: 'ok', ms: 9000 },
  ],
  judgeCalls: [
    { at: iso(9), use: 'lore', latencyMs: 1500, fallback: 'timeout' },
    { at: iso(70), use: 'warden', latencyMs: 200, fallback: null },
  ],
  journal: [
    { at: iso(15), kind: 'status', summary: 'Inner beat used for Ann' },
    { at: iso(56), kind: 'extraction', summary: 'read cadence msgs 0-3 · 3 accepted, 1 rejected' },
    { at: iso(57), kind: 'talk', summary: 'silence speaks (director)' },
    { at: iso(58), kind: 'lore', summary: 'lore-force-lost: 1 of 2 forced pick(s) did not reach the reply' },
    { at: iso(9999), kind: 'status', summary: 'Inner beat used for Ann' },
  ],
  chat: [
    { name: 'Max', isUser: true, sendDate: iso(5) },
    { name: 'Ann', isUser: false, swipeInfo: [{ gen_started: iso(8), gen_finished: iso(35), extra: { time_to_first_token: 5000 } }] },
  ],
  turns: [{ kind: 'turn', timing: { actMs: 30000, settleMs: 20000 } }],
});

test('pairs generate requests once each, skips other backend routes, keeps llama timings', () => {
  const calls = pairPayloads(input().payloads);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((call) => [call.stream, call.promptN, call.cacheN, call.gpuMs]), [[false, 900, 100, 3000], [true, null, null, null], [false, 5000, 0, 14000]]);
});

test('labels side requests by the model-call row that started with them, and leaves the rest unmatched', () => {
  const labelled = labelCalls(pairPayloads(input().payloads), input().modelCalls.slice(0, 1));
  assert.deepEqual(labelled.map((call) => call.pass), ['inner', 'reply', 'unmatched']);
});

test('coverage is the span both rings cover', () => {
  const window = coverage(input());
  assert.equal(window.from, T0 + 10000);
  assert.equal(window.to, T0 + 60000);
});

test('measures per pass and per judge use over the window, with pre-reply and dead time', () => {
  const report = measureSession(input(), { from: T0, to: T0 + 100000 });
  assert.equal(report.turns, 1);
  assert.equal(report.replies.generationsWithRequest, 1);
  assert.equal(report.replies.preRequestMedianS, 12);
  assert.equal(report.replies.turnToFirstRequestMedianS, 15);
  assert.equal(report.replies.deadSPerTurn, 15);
  assert.equal(report.replies.decodeMedianS, 10);
  assert.equal(report.replies.settleMedianS, 20);
  assert.deepEqual([report.passes.inner.calls, report.passes.inner.gpuSPerTurn, report.passes.inner.inTokMedian, report.passes.inner.cachedShare, report.passes.inner.preReplySPerTurn, report.passes.inner.deadSPerTurn], [1, 3, 1000, 0.1, 4, 4]);
  assert.deepEqual([report.passes.read.deadSPerTurn, report.passes.read.gpuSPerTurn, report.passes.read.outTokMedian], [0, 14, 400]);
  assert.equal(report.passes.living.remote, true);
  assert.equal(report.passes.living.gpuSPerTurn, null);
  assert.deepEqual([report.judge.lore.answeredShare, report.judge.lore.deadSPerTurn, report.judge.warden.answeredShare], [0, 1.5, 1]);
});

test('value counters read journal summaries inside the window only', () => {
  const value = valueCounts(input().journal, { from: T0, to: T0 + 100000 });
  assert.deepEqual(value.inner, { beatUsed: 1 });
  assert.deepEqual(value.read, { accepted: 3, rejected: 1, readsWithAccepted: 1 });
  assert.deepEqual(value.talk, { director: 1, silence: 1 });
  assert.deepEqual(value.loreSelect, { forcedLost: 1, forced: 2 });
});

test('extras value tallies proposal and op statuses', () => {
  const value = extrasValue({
    stagecraft: { proposals: [{ mode: 'review', ops: [{ status: 'pending' }, { status: 'rejected' }] }], created: [] },
    living: { proposals: [{ status: 'failed' }], passes: 4, ops: [] },
    agendaProposals: { proposals: [{ status: 'applied' }] },
    memory: { innerBeats: [{ used: true }, {}] },
    polish: [{ verdict: 'accepted' }],
  });
  assert.deepEqual(value.curatorOps, { pending: 1, rejected: 1 });
  assert.deepEqual(value.livingProposals, { failed: 1, passes: 4, ops: 0 });
  assert.deepEqual(value.innerBeats, { used: 1, unused: 1 });
  assert.deepEqual(value.polish, { accepted: 1 });
});
