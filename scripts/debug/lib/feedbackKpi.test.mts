import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedbackKpis, renderFeedback, turnPasses } from './feedbackKpi.mts';

const fb = (detail: Record<string, unknown>) => ({ kind: 'feedback', detail: { checkpoint: 'cp-one', route: 'api/model', off: [], ...detail } });

test('rates per 100 replies overall, per checkpoint and per route', () => {
  const rows = [
    fb({ kind: 'reply', turnId: 't1' }), fb({ kind: 'reply', turnId: 't1' }), fb({ kind: 'reply', turnId: 't2', checkpoint: 'cp-two' }), fb({ kind: 'reply', turnId: 't2', checkpoint: 'cp-two' }),
    fb({ kind: 'swipe', generated: true, turnId: 't1' }), fb({ kind: 'swipe', generated: false, turnId: 't1' }),
    fb({ kind: 'edit', line: 'reply', share: 0.5, turnId: 't2', checkpoint: 'cp-two' }), fb({ kind: 'edit', line: 'player', share: 1, turnId: 't2' }),
    fb({ kind: 'flag', turnId: 't2' }), fb({ kind: 'flag', by: 'author' }), fb({ kind: 'regenerate' }), fb({ kind: 'delete', count: 2 }), fb({ kind: 'empty-send' }),
    { kind: 'boundary', detail: {} },
  ];
  const report = feedbackKpis(rows);
  assert.ok(report);
  assert.equal(report.totals.replies, 4);
  assert.deepEqual(report.totals.counts, { swipes: 1, edits: 1, regenerates: 1, deletes: 1, flags: 1, emptySends: 1 });
  assert.equal(report.totals.rates.swipes, 25);
  assert.equal(report.totals.meanEditShare, 0.5);
  assert.equal(report.checkpoints['cp-two'].counts.edits, 1);
  assert.equal(report.routes['api/model'].replies, 4);
  assert.equal(feedbackKpis([{ kind: 'boundary' }]), null);
  assert.match(renderFeedback(report), /\| all \| 4 \| 25 \|/);
  assert.match(renderFeedback(null), /No feedback rows/);
});

test('C39: automatic recovery rows stay out of the player rates and are counted as recoveries', () => {
  const rows = [
    fb({ kind: 'reply' }), fb({ kind: 'reply' }), fb({ kind: 'swipe', generated: true, by: 'auto' }), fb({ kind: 'delete', count: 1, by: 'auto' }), fb({ kind: 'swipe', generated: true }),
  ];
  const report = feedbackKpis(rows);
  assert.ok(report);
  assert.equal(report.totals.counts.swipes, 1);
  assert.equal(report.totals.counts.deletes, 0);
  assert.equal(report.totals.rates.swipes, 50);
  assert.equal(report.totals.recoveries, 2);
  assert.equal(report.checkpoints['cp-one'].recoveries, 2);
  assert.match(renderFeedback(report), /automatic recoveries 2 \(not in the rates\)/);
});

test('by feature: switch off vs on and pass ran vs not, only with enough replies on each side', () => {
  const rows: Record<string, unknown>[] = [];
  for (let index = 0; index < 4; index += 1) {
    const turnId = `t${index}`;
    const off = index % 2 ? ['memory.promises'] : [];
    rows.push(fb({ kind: 'reply', turnId, off }), fb({ kind: 'reply', turnId, off }));
    if (index % 2) rows.push(fb({ kind: 'swipe', generated: true, turnId, off }));
    if (index < 2) rows.push({ kind: 'judge', turnId, detail: { use: 'lore' } });
    rows.push({ kind: 'model-call', turnId, detail: { role: 'read', pass: 'read' } });
  }
  assert.deepEqual([...(turnPasses(rows as never).get('t0') ?? [])].sort(), ['judge:lore', 'model:read']);
  const report = feedbackKpis(rows, { byFeature: true, minReplies: 4 });
  const promises = report?.byFeature?.switches.find((split) => split.key === 'memory.promises');
  assert.equal(promises?.off.replies, 4);
  assert.equal(promises?.off.rates.swipes, 50);
  assert.equal(promises?.on.rates.swipes, 0);
  const lore = report?.byFeature?.passes.find((split) => split.key === 'judge:lore');
  assert.equal(lore?.on.replies, 4);
  assert.equal(report?.byFeature?.passes.some((split) => split.key === 'model:read'), false);
  assert.equal(feedbackKpis(rows, { byFeature: true })?.byFeature?.switches.length, 0);
});
