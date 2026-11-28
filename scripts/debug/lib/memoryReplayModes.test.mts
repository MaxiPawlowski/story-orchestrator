import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairedDiff, pilotWindows, promotedIndexes, readKey, readsForWindow, readWindows, replayStore, sceneEndPrompt, sceneEnds, scoreUnion, type StoreRow } from './memoryReplayModes.mts';

const audit = (at: string, from: number, to: number, extra: Record<string, unknown> = {}) => ({ kind: 'audit', at, messageId: to, detail: { window: { from, to }, scope: ['q'], ...extra } });

test('readWindows keeps every audit with a window, prompt or not, in journal order', () => {
  const reads = readWindows('T1/a', [audit('2026-01-01T00:00:00Z', 0, 7), { kind: 'model-call' }, audit('2026-01-01T00:01:00Z', 5, 9, { prompt: 'p' })]);
  assert.deepEqual(reads.map((read) => [read.index, read.window.from, read.window.to]), [[0, 0, 7], [1, 5, 9]]);
  assert.equal(readKey(reads[1]), 'T1_a@read1');
});

test('readsForWindow takes only reads covering a labelled message; pilotWindows spreads', () => {
  const reads = readWindows('s', [audit('2026-01-01T00:00:00Z', 0, 3), audit('2026-01-01T00:01:00Z', 4, 8), audit('2026-01-01T00:02:00Z', 9, 12)]);
  assert.deepEqual(readsForWindow(reads, [5, 11]).map((read) => read.index), [1, 2]);
  assert.deepEqual(pilotWindows([1, 2, 3, 4, 5, 6], 3), [1, 3, 5]);
  assert.deepEqual(pilotWindows([1, 2], 5), [1, 2]);
});

test('scoreUnion scores each label on the reads covering its own message only', () => {
  const set = {
    windows: [{ item: 'w', session: 's' }],
    facts: [
      { id: 'f1', item: 'w', messageId: 2, durable: true, needles: [['lamp']] },
      { id: 'f2', item: 'w', messageId: 10, durable: true, needles: [['lamp']] },
      { id: 'f3', item: 'w', messageId: 20, durable: true, needles: [['lamp']] },
    ],
    negatives: [],
  } as never;
  const reads = readWindows('s', [audit('2026-01-01T00:00:00Z', 0, 5), audit('2026-01-01T00:01:00Z', 8, 12)]);
  const score = scoreUnion(set, reads, (read) => (read.index === 0 ? [{ text: 'The lamp is lit.', tier: 'facts', state: 'raw' }] : [{ text: 'Nothing here.', tier: 'facts', state: 'raw' }]));
  assert.deepEqual(score.perLabel.map((row) => row.factsTier), [true, false, false]);
  assert.equal(score.uncovered, 1);
});

test('pairedDiff counts ups and downs and is centred on the difference', () => {
  const labels = Array.from({ length: 20 }, (_, i) => ({ id: `l${i}`, item: `w${i % 5}` }));
  const result = pairedDiff(labels, (id) => Number(id.slice(1)) < 12, (id) => Number(id.slice(1)) < 4, 2000);
  assert.equal(result.up, 8);
  assert.equal(result.down, 0);
  assert.equal(result.diff, 0.4);
  assert.ok(result.ci95[0] > 0 && result.ci95[1] <= 1);
  assert.ok(result.signP < 0.01);
});

test('sceneEnds chains scenes by summary time; promotedIndexes reads ids only, once, in range', () => {
  const ends = sceneEnds('s', [{ id: 'a', tier: 'scene_history', messageId: 9 }, { id: 'x', tier: 'facts', messageId: 3 }, { id: 'b', tier: 'scene_history', messageId: 20 }], (row) => (row.id === 'a' ? 1 : 2));
  assert.deepEqual(ends.map((end) => [end.from, end.to]), [[0, 9], [10, 20]]);
  assert.deepEqual(promotedIndexes('<think>PROMOTE m1</think>PROMOTE m2\nPROMOTE m2\nPROMOTE m9\nPROMOTE m1 because', 3, (raw) => raw.replace(/<think>[\s\S]*?<\/think>/, '')), [1]);
  assert.match(sceneEndPrompt([{ text: 'A' }], 'T'), /m1: A\n\nTranscript:\nT$/);
});

test('replayStore counts facts evictions, archive survival and entity recall through injected ops', () => {
  const row = (id: string, tier: string, entity?: string): StoreRow => ({ id, tier, text: id, entities: entity ? [entity] : [], messageId: Number(id.slice(1)), expiration: 'permanent' });
  const ops = {
    add: (entries: StoreRow[], incoming: StoreRow[]) => [...entries, ...incoming],
    evict: (entries: StoreRow[], tier: string, cap: number) => {
      const live = entries.filter((entry) => entry.tier === tier && !entry.foldedInto);
      const drop = new Set(live.slice(0, Math.max(0, live.length - cap)).map((entry) => entry.id));
      return entries.map((entry) => (drop.has(entry.id) ? { ...entry, foldedInto: 'archive:evicted' } : entry));
    },
    isEvicted: (entry: StoreRow) => entry.foldedInto === 'archive:evicted',
    recall: (entries: StoreRow[], _query: string, entity: string) => entries.filter((entry) => entry.foldedInto && entry.entities?.includes(entity)).map((entry) => entry.id),
  };
  const rows = [row('f1', 'facts', 'Ana'), row('f2', 'facts'), row('s3', 'session_details'), row('f4', 'facts', 'Bo')].map((r, i) => ({ row: r, boundary: i }));
  const base = replayStore(rows, ops, { facts: 2 });
  assert.deepEqual(base.facts, { written: 3, evicted: 1, archived: 1, lost: 0, eligible: 1, recalled: 1 });
  const retiered = replayStore(rows, ops, { facts: 2 }, (r) => (r.tier === 'session_details' ? { ...r, tier: 'facts' } : r));
  assert.equal(retiered.facts.evicted, 2);
  assert.equal(retiered.facts.written, 4);
});
