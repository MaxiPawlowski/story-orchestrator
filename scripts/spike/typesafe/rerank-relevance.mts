import { register } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROJECT_ROOT } from './lib/client.mts';

register('./lib/loader.mts', import.meta.url);

const USAGE = `Usage: node --no-warnings --experimental-transform-types scripts/spike/typesafe/rerank-relevance.mts --prereg <note.json> --out <dir> [--runs 2] [--ask-timeout <ms>]

v3.0 92 B3: lore-relevance (test/fixtures/judge/lore-relevance.json) on arm rerank-local, through the real plugin handler
(SO_JUDGE_RERANK_URL). Only the production question shape (one noul per entry, the request loreSelect sends) is asked:
the reranker answers no score questions, so the fixture's Score-sort arm is not run. Ordering only, no min_p, as the
fixture's own runner (src/judge/loreRelevanceCalibration.ts); verdict against LORE_RANKING_FLOORS (precision@4 >= 0.85,
tie rate <= 0.05) per run, plus p50/p95 per turn (all chunks of a turn, serial) against loreSelect's 1500 ms.`;

const argv = process.argv.slice(2);
const option = (name: string) => {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
};
const prereg = option('--prereg');
const out = option('--out');
if (argv.includes('--help') || !prereg || !out) {
  console.log(USAGE);
  process.exit(argv.includes('--help') ? 0 : 1);
}
const note = JSON.parse(readFileSync(resolve(prereg), 'utf-8'));
if (note?.arm !== 'rerank-local' || !Array.isArray(note?.uses) || !note.uses.includes('lore-relevance')) throw new Error('the preregistration note must be for arm rerank-local and cover lore-relevance');
const runs = Number(option('--runs') ?? 2);
const timeoutMs = Number(option('--ask-timeout') ?? 30_000);

const judge = { ...(await import('@judge/index')), ...(await import('@judge/lore')), ...(await import('@judge/loreRanking')), ...(await import('@judge/loreRelevanceCalibration')) } as any;
const plugin = await import(pathToFileURL(resolve(PROJECT_ROOT, 'server-plugin', 'story-orchestrator-judge', 'index.mjs')).href);
const handlers = plugin.createHandlers({ accountsEnabled: false, log: () => undefined });
const transport = async (request: unknown) => {
  const reply: { status: number; body: any } = { status: 200, body: null };
  const res = {
    status(code: number) { reply.status = code; return res; },
    type() { return res; },
    set() { return res; },
    json(value: unknown) { reply.body = value; return res; },
    send(value: string) { reply.body = JSON.parse(value); return res; },
  };
  await handlers.localRerank({ body: request, headers: { [plugin.JUDGE_USE_HEADER]: 'lore' } }, res);
  if (reply.status !== 200) throw Object.assign(new Error(`plugin ${reply.status}: ${JSON.stringify(reply.body)}`), { status: reply.status });
  return reply.body;
};

const fixture = JSON.parse(readFileSync(join(PROJECT_ROOT, 'test', 'fixtures', 'judge', 'lore-relevance.json'), 'utf-8'));
const pooled = fixture.poolsFrom ? JSON.parse(readFileSync(join(PROJECT_ROOT, 'test', 'fixtures', 'judge', fixture.poolsFrom), 'utf-8')).pools ?? {} : {};
const cases = judge.resolveRelevanceCases({ ...fixture, pools: { ...pooled, ...(fixture.pools ?? {}) } });
const empty = cases.filter((entry: any) => !(entry.candidates ?? []).length).map((entry: any) => entry.id);
if (empty.length) throw new Error(`no candidates for ${empty.join(', ')}: the pool is missing`);
const percentile = (values: number[], share: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * share) - 1)] : null;
};
mkdirSync(resolve(out), { recursive: true });
const summaries = [];
for (let run = 1; run <= runs; run += 1) {
  const turns = [];
  const latencies: number[] = [];
  let model: string | null = null;
  let fallbacks = 0;
  for (const entry of cases) {
    const started = Date.now();
    const scored: Array<{ entry: any; score: number }> = [];
    for (const chunk of judge.buildLoreRequests(entry.candidates ?? [], entry.scene)) {
      const result = await judge.askJudge(transport, chunk.request, { timeoutMs });
      if (result.fallback) fallbacks += 1;
      model = model ?? result.model ?? null;
      if (result.answers) scored.push(...judge.readLore(result.answers, chunk.entries).map((pick: any) => ({ entry: pick.entry, score: pick.p })));
    }
    latencies.push(Date.now() - started);
    const ranked = [...scored].sort((left, right) => right.score - left.score || left.entry.uid - right.entry.uid).slice(0, judge.RANKING_CUTOFF + 1).map((pick) => ({ key: judge.loreKey(pick.entry), score: pick.score }));
    turns.push({ id: entry.id, ranked, considered: (entry.candidates ?? []).map(judge.loreKey), labels: entry.labels ?? {} });
  }
  const labelled = turns.filter((turn) => Object.keys(turn.labels).length > 0);
  const all = judge.rankingMetrics(turns);
  const metrics = { ...all, precisionAt4: judge.rankingMetrics(labelled).precisionAt4, ndcgAt4: judge.rankingMetrics(labelled).ndcgAt4 };
  const summary = { run, model, turns: turns.length, labelled: labelled.length, ...metrics, verdict: judge.loreRankingVerdict(metrics), fallbacks, p50TurnMs: percentile(latencies, 0.5), p95TurnMs: percentile(latencies, 0.95), budgetMs: 1500 };
  summaries.push({ ...summary, top: turns.map((turn) => ({ id: turn.id, picks: turn.ranked.map((pick) => ({ ...pick, label: turn.labels[pick.key] ?? null })) })) });
  console.log(JSON.stringify(summary));
}
writeFileSync(join(resolve(out), 'summary.json'), `${JSON.stringify({ finishedAt: new Date().toISOString(), prereg: note, summaries }, null, 2)}\n`);
