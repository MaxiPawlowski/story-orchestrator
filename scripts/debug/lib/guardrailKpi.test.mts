import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { GUARDRAIL_SOURCES, GUARDRAILS, guardrailKpis, kpiJumps, percentile, renderKpi, replyRouteOf, replyRoutes, UNKNOWN_ROUTE } from './guardrailKpi.mts';
import { kpiReport } from '../so-kpi.mts';
import { testTempDir } from '../../lib/testTemp.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');

const at = (second: number) => `2026-11-29T12:00:${String(second).padStart(2, '0')}Z`;
const boundary = (chatId: string, n: number) => ({ at: at(n), kind: 'boundary', boundary: n, messageId: n, summary: `boundary ${n}`, detail: { source: 'gate' }, chatId });
const story = (chatId: string, summary: string, n: number) => ({ at: at(n), kind: 'story', boundary: n, messageId: n, summary, chatId });
const judge = (use: string, latencyMs: number, extra: Record<string, unknown> = {}) => ({ at: at(1), kind: 'judge', boundary: 1, messageId: 1, summary: `judge ${use}`, detail: { use, latencyMs, route: 'judge:typesafe:jev', ...extra }, chatId: 'a' });
const call = (role: string, pass: string, ms: number, result = 'ok') => ({ at: at(2), kind: 'model-call', boundary: -1, messageId: -1, summary: `${pass}: ${result}`, detail: { role, pass, ms, result, route: 'r1', chatId: 'a' }, chatId: 'a' });

test('every guardrail summary is the product string, verbatim', () => {
  for (const [id, summary] of Object.entries(GUARDRAILS)) {
    const source = readFileSync(join(ROOT, GUARDRAIL_SOURCES[id as keyof typeof GUARDRAILS]), 'utf-8');
    assert.ok(source.includes(JSON.stringify(summary)), `${id} drifted from ${GUARDRAIL_SOURCES[id as keyof typeof GUARDRAILS]}`);
  }
});

test('rates are per 100 committed replies, per chat, per route and overall; all three cross-voice cuts count', () => {
  const rows = [
    { at: at(0), kind: 'session', boundary: 0, messageId: -1, summary: 's', detail: { chatId: 'a', storyId: 'st' } },
    ...Array.from({ length: 10 }, (_, n) => boundary('a', n)),
    ...Array.from({ length: 10 }, (_, n) => boundary('b', n)),
    { ...boundary('a', 11), detail: { source: 'manual' } },
    story('a', GUARDRAILS.crossVoiceTrimmed, 1), story('a', GUARDRAILS.crossVoiceLeadTrimmed, 2), story('a', GUARDRAILS.crossVoiceSaidTrimmed, 3),
    story('a', GUARDRAILS.ownName, 4), story('b', GUARDRAILS.emptyAsked, 5), story('b', GUARDRAILS.emptyLeft, 6), story('b', GUARDRAILS.refused, 7),
    story('b', GUARDRAILS.thoughtLeak, 8), story('b', 'A reply came back empty', 9), story('b', GUARDRAILS.strayScript, 10),
  ];
  const report = guardrailKpis(rows, new Map([['a', 'm1'], ['b', 'm1']]));
  const a = report.sessions.find((entry) => entry.chatId === 'a');
  assert.equal(a?.replies, 10, 'a manual (author) boundary is not a reply');
  assert.equal(a?.storyId, 'st');
  assert.equal(a?.rates.crossVoiceTrims, 30);
  assert.equal(a?.rates.ownName, 10);
  assert.equal(report.totals.replies, 20);
  assert.equal(report.totals.rates.crossVoiceTrims, 15);
  assert.equal(report.totals.rates.emptyReplies, 10);
  assert.equal(report.totals.rates.refusals, 5);
  assert.equal(report.totals.rates.thoughtLeak, 5);
  assert.equal(report.totals.rates.strayScript, 5);
  assert.deepEqual(report.routes.map((route) => [route.route, route.chats, route.replies]), [['m1', 2, 20]]);
});

test('judge latency counts answered uncached calls; fallbacks and cache hits are results, not latency', () => {
  const report = guardrailKpis([judge('lore', 100), judge('lore', 300), judge('lore', 900, { fallback: 'timeout' }), judge('lore', 0, { cached: true }), judge('lore', 5, { fallback: 'disabled' })]);
  assert.deepEqual(report.judge.lore, { calls: 4, answered: 3, p50: 100, p95: 300, results: { ok: 2, timeout: 1, cached: 1 }, routes: ['judge:typesafe:jev'], cached: 1 });
});

test('model-call latency per role/pass over ok calls; polish calls count toward the polish rate', () => {
  const report = guardrailKpis([boundary('a', 1), call('read', 'read', 1000), call('read', 'read', 3000), call('read', 'read', 50, 'timeout'), call('synthesis', 'canon', 200), call('polish', 'polish', 400)]);
  assert.deepEqual(report.modelCalls.read, { calls: 3, answered: 2, p50: 1000, p95: 3000, results: { ok: 2, timeout: 1 }, routes: ['r1'] });
  assert.equal(report.modelCalls['synthesis/canon'].p50, 200);
  assert.equal(report.totals.rates.polishCalls, 100);
});

test('the reply route is the streamed request model, api and sampler fingerprint; side passes and responses are not replies', () => {
  const body = { stream: true, model: 'Artemis', api_type: 'llamacpp', temperature: 1, min_p: 0.05 };
  assert.match(replyRouteOf({ chatId: 'a', parsedBody: body }) ?? '', /^Artemis \[llamacpp\] samplers#[0-9a-f]{6}$/);
  assert.equal(replyRouteOf({ chatId: 'a', parsedBody: { ...body, stream: false } }), null);
  assert.equal(replyRouteOf({ chatId: 'a', parsedBody: { ...body, so_pass: 'read' } }), null);
  assert.equal(replyRouteOf({ kind: 'response', chatId: 'a', parsedBody: body }), null);
  const routes = replyRoutes([{ chatId: 'a', parsedBody: body }, { chatId: 'a', parsedBody: { ...body, temperature: 0.7 } }, { chatId: 'a', parsedBody: body }]);
  assert.equal(routes.get('a'), replyRouteOf({ parsedBody: body }));
  assert.equal(guardrailKpis([boundary('z', 1)]).sessions[0].route, UNKNOWN_ROUTE);
});

test('a jump vs baseline is flagged for rates and p95 latency, a small move is not', () => {
  const rows = (trims: number, latency: number) => [
    ...Array.from({ length: 40 }, (_, n) => boundary('a', n)),
    ...Array.from({ length: trims }, (_, n) => story('a', GUARDRAILS.crossVoiceTrimmed, n)),
    ...Array.from({ length: 20 }, () => judge('scene', latency)),
  ];
  const base = guardrailKpis(rows(2, 1000));
  assert.deepEqual(kpiJumps(guardrailKpis(rows(3, 1100)), base), []);
  assert.deepEqual(kpiJumps(guardrailKpis(rows(8, 2000)), base), ['crossVoiceTrims: 20 per 100 replies (baseline 5)', 'judge scene p95: 2000 ms (baseline 1000 ms)']);
  assert.match(renderKpi({ ...base, flags: [] }), /No jump vs baseline/);
});

test('percentile is nearest-rank', () => {
  assert.equal(percentile([5, 1, 3, 2, 4], 0.5), 3);
  assert.equal(percentile([], 0.95), null);
});

test('so-kpi reads a session dir through the loader: duplicates do not double a rate', async () => {
  const dir = await testTempDir('so-kpi-');
  const lines = [...Array.from({ length: 4 }, (_, n) => boundary('a', n)), story('a', GUARDRAILS.ownName, 1)];
  await writeFile(join(dir, 'journal.jsonl'), `${[...lines, ...lines].map((entry) => JSON.stringify(entry)).join('\n')}\n`, 'utf-8');
  await writeFile(join(dir, 'payloads.jsonl'), `${JSON.stringify({ chatId: 'a', parsedBody: { stream: true, model: 'M', api_type: 'llamacpp' } })}\n`, 'utf-8');
  const report = await kpiReport(dir);
  assert.equal(report.source?.duplicates, 5);
  assert.equal(report.totals.replies, 4);
  assert.equal(report.totals.rates.ownName, 25);
  assert.match(report.sessions[0].route, /^M \[llamacpp\]/);
});
