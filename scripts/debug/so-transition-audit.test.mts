import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditJournal, dedupeRows, parseValue, type JournalRow, type StoryShape } from './so-transition-audit.mts';

const story: StoryShape = {
  qualities: [
    { key: 'oath', source: 'extractor', commit_evidence: { sworn: 'swear' } },
    { key: 'banner', source: 'extractor' },
    { key: 'found', source: 'extractor' },
    { key: 'storm', source: 'code', roll: { sides: 6, target: 6 } },
  ],
  checkpoints: [{ id: 'hall', start: true }, { id: 'road' }, { id: 'wall' }],
  transitions: [{ from: 'hall', to: 'road' }, { from: 'road', to: 'wall', urgent: true }],
};

const at = (n: number) => `2026-11-29T10:${String(n).padStart(2, '0')}:00.000Z`;
const boundary = (n: number, applied: Array<{ origin: string; deltas: string[] }>): JournalRow =>
  ({ at: at(n), kind: 'boundary', boundary: n, messageId: n * 2, summary: `b${n}`, detail: { source: 'gate', applied, discarded: [] } });
const fire = (n: number, from: string, to: string, gate: unknown): JournalRow =>
  ({ at: at(n), kind: 'transition', boundary: n, messageId: n * 2, summary: `${from} → ${to}`, detail: { gate, source: 'gate' } });
const read = (id: string, from: number, to: number): JournalRow =>
  ({ at: at(0), kind: 'extraction', boundary: -1, messageId: to, summary: `read cadence msgs ${from}-${to} → 2 accepted`, detail: { auditId: id } });
const delta = (id: string, q: string, evidence: string): JournalRow =>
  ({ at: at(0), kind: 'delta', boundary: -1, messageId: 0, summary: `${q} = x`, detail: { auditId: id, evidence } });
const prompt: JournalRow = { at: at(0), kind: 'audit', boundary: -1, messageId: 0, summary: 'audit', detail: { prompt: '[3] Rin (player): We swear it under the Red Hand.\n[4] Guard: Pass.' } };

test('values parse to the types the journal flattened', () => {
  assert.equal(parseValue('true'), true);
  assert.equal(parseValue('3'), 3);
  assert.equal(parseValue('Red Hand'), 'Red Hand');
  assert.equal(parseValue(''), '');
});

test('duplicated tail lines count once', () => {
  const row = boundary(1, []);
  assert.equal(dedupeRows([row, { ...row }, boundary(2, [])]).length, 2);
});

test('one read meeting a two-leaf gate is single-read; a roll beside a fresh read is roll-decided', () => {
  const both = { all: [{ q: 'oath', op: '==', v: 'sworn' }, { q: 'banner', op: '!=', v: '' }] };
  const wall = { all: [{ q: 'storm', op: '==', v: true }, { q: 'found', op: '==', v: true }] };
  const rows = [
    prompt, read('r1', 1, 4), delta('r1', 'oath', 'We swear it'), delta('r1', 'banner', 'under the Red Hand'), read('r2', 9, 10),
    boundary(1, []), boundary(2, []), boundary(3, [{ origin: 'r1', deltas: ['oath=sworn', 'banner=Red Hand'] }]), fire(3, 'hall', 'road', both), fire(3, 'hall', 'road', both),
    boundary(4, []), boundary(5, [{ origin: 'r2', deltas: ['found=false'] }]), boundary(6, [{ origin: 'r2', deltas: ['found=true'] }]), fire(6, 'road', 'wall', wall),
  ];
  const audits = auditJournal(rows, story);
  assert.equal(audits.length, 2);
  assert.deepEqual(audits[0].early, ['single-read']);
  assert.deepEqual(audits[0].leaves.map((leaf) => [leaf.source, leaf.since, leaf.player === true]), [['read', 3, true], ['read', 3, true]]);
  assert.equal(audits[1].inCheckpoint, 3);
  assert.deepEqual(audits[1].leaves.map((leaf) => leaf.source), ['roll', 'read']);
  assert.deepEqual(audits[1].early, ['roll-decided']);
});

test('a leaf that held from an earlier boundary settles the roll', () => {
  const wall = { all: [{ q: 'storm', op: '==', v: true }, { q: 'found', op: '==', v: true }] };
  const rows = [read('r2', 1, 2), boundary(1, [{ origin: 'r2', deltas: ['found=true'] }]), boundary(2, []), fire(2, 'road', 'wall', wall)];
  assert.deepEqual(auditJournal(rows, story)[0].early, []);
});
