import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { dedupeJournalText, journalKeys, journalRowKey, journalRows, loadJournal, parseJournal } from './journalLoad.mts';
import { testTempDir } from '../../lib/testTemp.mjs';

const row = (at: string, kind: string, summary: string, detail?: Record<string, unknown>, chatId = 'c1') => ({ at, boundary: 1, messageId: 2, kind, summary, ...(detail ? { detail } : {}), chatId });
const jsonl = (rows: unknown[]) => `${rows.map((entry) => JSON.stringify(entry)).join('\n')}\n`;

test('exact duplicate rows are dropped, first occurrence and its line kept', () => {
  const judge = row('2026-11-29T11:30:00Z', 'judge', 'judge lore in 300 ms', { use: 'lore', latencyMs: 300 });
  const load = parseJournal(jsonl([judge, row('2026-11-29T11:30:01Z', 'boundary', 'boundary 2'), judge]));
  assert.equal(load.total, 3);
  assert.equal(load.unique, 2);
  assert.equal(load.duplicates, 1);
  assert.deepEqual(load.rows.map((entry) => entry.line), [1, 2]);
});

test('rows that differ only in detail, chat or time are all kept', () => {
  const same = row('2026-11-29T11:30:00Z', 'delta', 'path = wendhope', { evidence: 'a' });
  const rows = [same, { ...same, detail: { evidence: 'b' } }, { ...same, chatId: 'c2' }, { ...same, at: '2026-11-29T11:30:01Z' }];
  assert.equal(parseJournal(jsonl(rows)).duplicates, 0);
  assert.equal(new Set(rows.map(journalRowKey)).size, 4);
});

test('the key does not depend on field order once parsed back', () => {
  const written = row('2026-11-29T11:30:00Z', 'judge', 'judge scene in 9 ms', { use: 'scene' });
  assert.equal(journalRowKey(JSON.parse(JSON.stringify(written))), journalRowKey(written));
});

test('a malformed line is counted, kept as unparsed, and never a row value', () => {
  const load = parseJournal(`{"at":"x","kind":"status","summary":"ok"}\n{broken\n`);
  assert.equal(load.malformed, 1);
  assert.equal(journalRows(`{"at":"x","kind":"status","summary":"ok"}\n{broken\n`).length, 1);
});

test('dedupeJournalText keeps the original bytes of the first copy of each row', () => {
  const line = '{"at":"2026-11-29T11:30:00Z","kind":"judge","summary":"judge lore in 300 ms","chatId":"c1"}';
  assert.equal(dedupeJournalText(`${line}\r\n${line}\r\n`), `${line}\n`);
});

test('loadJournal and journalKeys read a file; a missing file is empty', async () => {
  const dir = await testTempDir('so-journal-load-');
  const path = join(dir, 'journal.jsonl');
  await writeFile(path, jsonl([row('t1', 'status', 'a'), row('t1', 'status', 'a'), row('t2', 'status', 'b')]), 'utf-8');
  assert.equal(loadJournal(path).unique, 2);
  assert.equal(journalKeys(path).size, 2);
  assert.equal(loadJournal(join(dir, 'missing.jsonl')).total, 0);
});
