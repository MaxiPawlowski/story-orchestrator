import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

register('./lib/loader.mts', import.meta.url);

const USAGE = `Usage: node --no-warnings --experimental-transform-types scripts/spike/typesafe/beat-same-score.mts <fixture.json>:<golden.json> [...more pairs]

Scores recorded beatSame answers (v3.0 67 2.1): the hold threshold is chosen on the dev rows of every pair given,
then same-event recall, new-event wrongly held and p95 are reported on the held-out rows, per pair and pooled.`;

const pairs = process.argv.slice(2).map((arg) => {
  const split = arg.lastIndexOf('.json:');
  return split < 0 ? null : { fixture: resolve(arg.slice(0, split + 5)), golden: resolve(arg.slice(split + 6)) };
});
if (!pairs.length || pairs.some((pair) => !pair)) {
  console.log(USAGE);
  process.exit(1);
}

const { buildBeatSameRequest, readBeatSame } = await import('@judge/beat');
const { chooseBeatThreshold, scoreBeatSame } = await import('@judge/beatCalibration');
const { quantile: percentile } = await import('@judge/stats');

const loaded = pairs.map((pair) => {
  const fixture = JSON.parse(readFileSync(pair!.fixture, 'utf-8'));
  const golden = JSON.parse(readFileSync(pair!.golden, 'utf-8'));
  const byRequest = new Map<string, any>(golden.calls.map((call: any) => [JSON.stringify([call.state, call.questions]), call]));
  const reads = new Map<string, number | null>();
  const latencies: number[] = [];
  for (const row of fixture.rows) {
    const request = buildBeatSameRequest(row.input);
    const call = byRequest.get(JSON.stringify([request.state, request.questions]));
    reads.set(row.id, call ? readBeatSame(call.answers) : null);
    if (call && typeof call.latencyMs === 'number') latencies.push(call.latencyMs);
  }
  return { name: pair!.golden, fixture, reads, latencies, sent: golden.sent ?? null };
});

const floors = loaded[0].fixture.floors;
const reads = new Map(loaded.flatMap((entry) => [...entry.reads.entries()]));
const all = loaded.flatMap((entry) => entry.fixture.rows);
const dev = all.filter((row: any) => row.split === 'dev');
const held = all.filter((row: any) => row.split === 'heldout');
const threshold = chooseBeatThreshold(dev, reads, floors.newHeldMax);
const latencies = loaded.flatMap((entry) => entry.latencies);
const report = {
  floors,
  threshold,
  dev: scoreBeatSame(dev, reads, threshold),
  heldout: scoreBeatSame(held, reads, threshold),
  perPair: loaded.map((entry) => ({
    golden: entry.name.replace(/^.*[\\/]/, ''),
    sent: entry.sent,
    heldout: scoreBeatSame(entry.fixture.rows.filter((row: any) => row.split === 'heldout'), reads, threshold),
    all: scoreBeatSame(entry.fixture.rows, reads, threshold),
  })),
  p50Ms: percentile(latencies, 0.5),
  p95Ms: percentile(latencies, 0.95),
};
const pass = report.heldout.sameRecall >= floors.sameRecall && report.heldout.newHeldRate <= floors.newHeldMax && (report.p95Ms ?? Infinity) <= floors.p95Ms;
console.log(JSON.stringify({ ...report, pass }, null, 2));
process.exit(pass ? 0 : 2);
