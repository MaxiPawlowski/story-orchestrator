import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { FIXTURE_SETS } from './so-live-suite.mts';

const FIX = path.join(process.cwd(), 'test/fixtures');

test('v3.0 64 B1: the ledger fixtures are their own live-suite set, so the pinned extractor denominator (43) stays', () => {
  const files = fs.readdirSync(FIX);
  const ledger = files.filter((file) => FIXTURE_SETS.ledger.test(file)).map((file) => file.replace('.story.json', '')).sort();
  assert.deepEqual(ledger, ['ledger01-role-then-name']);
  assert.equal(files.filter((file) => FIXTURE_SETS.extractor.test(file)).length, 43);
  for (const name of ledger) for (const kind of ['transcript', 'expected']) assert.ok(files.includes(`${name}.${kind}.json`), `${name} has its ${kind}`);
});

test('v3.0 64 B1: the role-then-name expectation is frozen before any live answer and names both sides', () => {
  const text = fs.readFileSync(path.join(FIX, 'ledger01-role-then-name.expected.json'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(createHash('sha256').update(text).digest('hex').slice(0, 16), '8f2fce3fd4ed904c');
  const expected = JSON.parse(text);
  assert.deepEqual(expected.ledger.mustContain, ['maren']);
  assert.deepEqual(expected.ledger.mustNotContain, ['guard character']);
  assert.equal(expected.spec.epistemicLedgerCapable, true);
});
