import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { testTempDirSync } from '../../lib/testTemp.mjs';
import { batchListProblems, loadBatchLists } from './batchLists.mts';
import { adolionSeedArgs, appendTrend, compareNights, foldRows, liveSuiteFromOutput, nightId, ownerPlaying, previousNight, renderDigest, rowVerdict, TREND_CAP, type NightlyResults, type RowResult } from './nightly.mts';
import { RECORD_FILE } from './evidenceArchive.mts';
import { liveLaneBundle, rowBundleProblems, type LaneBundle } from './laneBundle.mts';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const row = (id: string, verdict: RowResult['verdict']): RowResult => ({ id, kind: 'scenario', target: `test/scenarios/${id}.json`, verdict, runs: [], failures: [], dirs: [] });
const night = (id: string, rows: RowResult[], extra: Partial<NightlyResults> = {}): NightlyResults => ({
  schema: 'so-nightly/1', id, ran: true, reason: null, startedAt: `${id}T03:30:00.000Z`, endedAt: null, list: 'nightly', lane: 96, pod: 7, build: { commit: 'abc', bundle: 'def', worktree: 'w' },
  preflight: {}, rows, liveSuite: null, kpi: null, comparison: null, ownerSettingsChanged: false, archive: null, notes: [], ...extra,
});

test('row verdict folds repeats', () => {
  assert.equal(rowVerdict(['GREEN', 'GREEN']), 'GREEN');
  assert.equal(rowVerdict(['GREEN', 'RED']), 'MIXED');
  assert.equal(rowVerdict(['RED', 'RED']), 'RED');
  assert.equal(rowVerdict(['RED', 'INCOMPLETE']), 'RED');
  assert.equal(rowVerdict(['GREEN', 'INCOMPLETE']), 'INCOMPLETE');
  assert.equal(rowVerdict(['NOT-RUNNABLE', 'NOT-RUNNABLE']), 'NOT-RUNNABLE');
  assert.equal(rowVerdict([]), 'INCOMPLETE');
});

test('foldRows keeps list order and a row with no runs is INCOMPLETE', () => {
  const folded = foldRows([{ id: 'a', kind: 'scenario', target: 'a', model: 'any' }, { id: 'b', kind: 'script', target: 'b', model: 'any' }], [
    { id: 'a', run: 2, status: 'RED', ms: 1000, failures: ['x'], dir: 'd2' }, { id: 'a', run: 1, status: 'GREEN', ms: 1000, failures: [], dir: 'd1' },
  ]);
  assert.deepEqual(folded.map((entry) => [entry.id, entry.verdict]), [['a', 'MIXED'], ['b', 'INCOMPLETE']]);
  assert.deepEqual(folded[0].runs.map((run) => run.run), [1, 2]);
});

test('a regression is a GREEN row now red; fixed and new rows are named apart', () => {
  const previous = night('2026-11-28', [row('a', 'GREEN'), row('b', 'RED'), row('c', 'GREEN'), row('d', 'INCOMPLETE')]);
  const current = night('2026-11-29', [row('a', 'MIXED'), row('b', 'GREEN'), row('c', 'GREEN'), row('d', 'RED'), row('e', 'RED')]);
  const comparison = compareNights(current, previous, ['refusals: 5 per 100 replies (baseline 1)']);
  assert.deepEqual(comparison.regressions, ['a: GREEN -> MIXED']);
  assert.deepEqual(comparison.fixed, ['b: RED -> GREEN']);
  assert.deepEqual(comparison.newRows, ['e']);
  assert.equal(comparison.against, '2026-11-28');
  assert.equal(comparison.kpiFlags.length, 1);
});

test('a live-suite tier that drops below its floor is a regression', () => {
  const suite = (ok: boolean, passed: number) => ({ ok, code: ok ? 0 : 1, total: 5, passed, tiers: { facts: { passed, scored: 5, ok } }, dir: null });
  const comparison = compareNights(night('b', [], { liveSuite: suite(false, 2) }), night('a', [], { liveSuite: suite(true, 5) }));
  assert.deepEqual(comparison.regressions, ['live suite facts: 5/5 -> 2/5 (below floor)']);
});

test('first night has nothing to compare with', () => {
  const comparison = compareNights(night('a', [row('x', 'RED')]), null);
  assert.equal(comparison.against, null);
  assert.deepEqual(comparison.regressions, []);
});

test('previousNight skips not-run nights, dry runs and the current one', () => {
  const root = testTempDirSync('so-nightly-');
  const put = (id: string, value: Partial<NightlyResults>) => { mkdirSync(join(root, id), { recursive: true }); writeFileSync(join(root, id, 'results.json'), JSON.stringify(night(id, [], value))); };
  put('2026-11-27', {});
  put('2026-11-28', { ran: false, reason: 'box gone' });
  put('2026-11-28-dry', { ran: false, dryRun: true });
  put('2026-11-29', {});
  assert.equal(previousNight(root, '2026-11-29')?.id, '2026-11-27');
  assert.equal(previousNight(root, '2026-11-30')?.id, '2026-11-29');
});

test('nightId is the local date, with a time suffix when the day is taken', () => {
  const at = new Date(2026, 10, 29, 3, 30);
  assert.equal(nightId(at, () => false), '2026-11-29');
  assert.equal(nightId(at, (id) => id === '2026-11-29'), '2026-11-29-0330');
});

test('owner rule: controller text loaded or busy, or a chat saved in the last 10 minutes', () => {
  const now = Date.parse('2026-11-29T03:30:00Z');
  assert.equal(ownerPlaying({ controller: null, newestChatMs: null, now }), null);
  assert.equal(ownerPlaying({ controller: { text: { pid: null }, activeText: 0, waitingText: 0 }, newestChatMs: now - 11 * 60_000, now }), null);
  assert.match(String(ownerPlaying({ controller: { text: { pid: 42 } }, newestChatMs: null, now })), /text model loaded/);
  assert.match(String(ownerPlaying({ controller: { text: {}, activeText: 1 }, newestChatMs: null, now })), /text requests/);
  assert.match(String(ownerPlaying({ controller: null, newestChatMs: now - 60_000, now })), /chat was saved 60 s ago/);
});

test('trend keeps one entry per night id and caps its length', () => {
  let trend = appendTrend(null, night('2026-11-29', [row('a', 'GREEN'), row('b', 'RED')]));
  trend = appendTrend(trend, night('2026-11-29', [row('a', 'GREEN'), row('b', 'GREEN')]));
  assert.equal(trend.nights.length, 1);
  assert.equal(trend.nights[0].green, 2);
  for (let index = 0; index < TREND_CAP + 5; index += 1) trend = appendTrend(trend, night(`n${index}`, []));
  assert.equal(trend.nights.length, TREND_CAP);
});

test('live suite summary parses the final JSON block', () => {
  const output = 'ok   facts      4/5 floor 0.8\n{\n  "total": 5,\n  "passed": 4,\n  "tiers": {\n    "facts": {\n      "passed": 4,\n      "scored": 5,\n      "ok": true\n    }\n  },\n  "ok": true\n}\nbundle: 252510a3 (frozen)\nevidence: C:/x\n';
  const parsed = liveSuiteFromOutput(output, 0, 'C:/x');
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.tiers.facts, { passed: 4, scored: 5, ok: true });
  assert.equal(liveSuiteFromOutput('crashed', 1, null).ok, null);
  const stamped = output.split('\n').map((line) => (line ? `2026-11-29T18:38:15.822Z ${line}` : line)).join('\r\n');
  assert.deepEqual(liveSuiteFromOutput(stamped, 1, null).tiers.facts, { passed: 4, scored: 5, ok: true });
});

test('digest names regressions first and says not run with the reason', () => {
  const ran = night('2026-11-29', [row('a', 'RED')], { comparison: { against: '2026-11-28', regressions: ['a: GREEN -> RED'], fixed: [], newRows: [], kpiFlags: [] } });
  const digest = renderDigest(ran);
  assert.ok(digest.indexOf('## Regressions') < digest.indexOf('## Rows'));
  assert.match(digest, /\*\*a: GREEN -> RED\*\*/);
  assert.match(renderDigest(night('x', [], { ran: false, reason: 'the Vast box is unreachable' })), /\*\*Not run\*\*: the Vast box is unreachable/);
});

test('the nightly batch list is valid and every scenario row needs a model lane', () => {
  const file = loadBatchLists(REPO_ROOT, 'nightly');
  assert.deepEqual(batchListProblems(file, REPO_ROOT), []);
  for (const entry of Object.values(file.lists).flatMap((list) => list.rows).filter((entry) => entry.kind === 'scenario')) {
    const fixture = JSON.parse(readFileSync(resolve(REPO_ROOT, entry.target), 'utf-8'));
    assert.equal(fixture.requires?.lane, 'model', entry.target);
  }
});

test('records-only archives keep records, never page or server captures', () => {
  for (const name of ['record.json', 'evidence.json', 'runner.log', 'batch.json', 'bundle.json', 'batch-2026-11-29T03-30-00-000Z.json']) assert.ok(RECORD_FILE.test(name), name);
  for (const name of ['page.jsonl', 'page-summary.json', 'server.log', 'tunnel.json', 'journal.jsonl', 'payloads.jsonl.gz', 'llama-server.0.log', 'pod.json', '2026-11-29T18-36-01-700Z_so-scenario-failure.json']) assert.ok(!RECORD_FILE.test(name), name);
});

test('the adolion seed freezes the nightly worktree build, the one the batch freezes', () => {
  const args = adolionSeedArgs('adolion-fresh.mts', 96, 'C:\dev\so-nightly');
  assert.deepEqual(args, ['adolion-fresh.mts', 'seed', '96', '--resume', '--bundle', 'C:\dev\so-nightly']);
});

test('a lane bundle record whose route died is not frozen (2026-11-30 nightly: stale 0f6d87d5 vs served 14ecc6cb)', () => {
  const record: LaneBundle = { sha256: '0f6d87d5aa', source: 'C:\dev\so-nightly', kind: 'checkout', frozenAt: '2026-11-29T18:16:07.397Z', dir: 'd', pid: 32300 };
  const alive = (pid: number) => pid === 32300;
  assert.equal(liveLaneBundle(record, null, () => false), null);
  assert.equal(liveLaneBundle(record, { pid: 32300, sha256: '0f6d87d5aa' }, () => false), null);
  assert.equal(liveLaneBundle(record, { pid: 1, sha256: '0f6d87d5aa' }, alive), null);
  assert.equal(liveLaneBundle(record, { pid: 32300, sha256: 'other' }, alive), null);
  assert.equal(liveLaneBundle({ ...record, pid: null }, { pid: 32300, sha256: '0f6d87d5aa' }, alive), null);
  assert.equal(liveLaneBundle(null, null, alive), null);
  assert.equal(liveLaneBundle(record, { pid: 32300, sha256: '0f6d87d5aa' }, alive), record);
  const stale = liveLaneBundle(record, null, () => false);
  assert.deepEqual(rowBundleProblems({ frozen: stale?.sha256 ?? null, start: '14ecc6cb', end: '14ecc6cb' }), []);
  assert.equal(rowBundleProblems({ frozen: record.sha256, start: '14ecc6cb', end: '14ecc6cb' }).length, 1);
});
