import { register } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROJECT_ROOT } from './lib/client.mts';

register('./lib/loader.mts', import.meta.url);

const USAGE = `Usage: node --no-warnings --experimental-transform-types scripts/spike/typesafe/rerank-fit.mts --run <matrix out dir> --out <map.json> [--fixture lore[,lore-exclusive]]

v3.0 92 B3: fits the reranker's score map (raw relevance score -> P(needed)) from a matrix run of arm rerank-local with
no map (served id ...+raw). Only the tuning fixtures count (default lore; a held-out twin is refused), only run 1 and
never a rotated pass. Each score is labelled by its case's \`needed\` list, the gold labels of the fixture; no answer
becomes a label. Point SO_JUDGE_RERANK_MAP at the written file, restart the reranker (its served id becomes ...+iso-<hash>)
and only then run the held-out twin.`;

const argv = process.argv.slice(2);
const option = (name: string) => {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
};
const run = option('--run');
const out = option('--out');
if (argv.includes('--help') || !run || !out) {
  console.log(USAGE);
  process.exit(argv.includes('--help') ? 0 : 1);
}
const fixtures = (option('--fixture') ?? 'lore').split(',').map((name) => name.trim()).filter(Boolean);
const callsFile = join(resolve(run), 'calls.jsonl');
if (!existsSync(callsFile)) throw new Error(`no calls.jsonl in ${run}`);

const { buildScoreMap, rerankPairs } = await import(pathToFileURL(resolve(PROJECT_ROOT, 'scripts', 'local', 'rerankMap.mjs')).href);
const judge = { ...(await import('@judge/lore')), ...(await import('@judge/loreCalibration')) } as any;

const calls = readFileSync(callsFile, 'utf-8').split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line))
  .filter((call) => call.arm === 'rerank-local' && call.run === 1 && !call.rotated && fixtures.includes(call.fixture));
const models = [...new Set(calls.map((call) => call.model).filter(Boolean))];
if (models.length !== 1 || !String(models[0]).endsWith('+raw')) throw new Error(`fit on one unmapped reranker (served id ...+raw); this run answered as ${models.join(', ') || 'nothing'}`);
const cases = fixtures.flatMap((name) => judge.resolveLoreCases(JSON.parse(readFileSync(join(PROJECT_ROOT, 'test', 'fixtures', 'judge', `${name}.json`), 'utf-8'))));
const { pairs, unmatched } = rerankPairs(calls, cases, (entry: any) => judge.buildLoreRequests(entry.candidates ?? [], entry.scene), judge.loreKey);
const map = buildScoreMap(pairs, { fitOn: fixtures, model: models[0] });
writeFileSync(resolve(out), `${JSON.stringify({ ...map, fittedAt: new Date().toISOString(), run: resolve(run), unmatchedCalls: unmatched }, null, 2)}\n`);
console.log(`wrote ${resolve(out)}: ${map.id}, ${map.pairs} scores (${map.positives} needed), ${map.x.length} points, ${unmatched} calls unmatched`);
