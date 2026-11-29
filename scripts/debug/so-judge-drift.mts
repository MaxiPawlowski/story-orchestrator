import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  compareItem, formatReport, goldenIndex, goldenItems, goldenReferences, loadFloors, loadGoldenCalls, raterPrompt, RATER_SYSTEM,
  readDriftSource, reportByUse, solReferences, USE_FIXTURE, type DriftItem, type ItemVerdict,
} from './lib/judgeDrift.mts';
import { askSolAgent, mapLimit, parseJsonObject, withRetry } from './lib/solCall.mts';
import { refuseFastModel, SOL_MODEL } from './lib/e0LabelRun.mts';
import { dedupeJournalText } from './lib/journalLoad.mts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GOLDENS = join(ROOT, 'test', 'goldens', 'judge');

const USAGE = `Usage: node scripts/debug/so-judge-drift.mts <command> [options]

v3.0 73 W-H: judge drift. The page keeps a seeded ~3% sample of answered judge calls (switch judge.driftSample) in
the chat's own extras.judge.drift; this tool exports it, re-labels it offline and reports agreement per use against
the use's calibration floor. It never changes routing: the uncalibrated refusal stays the only automatic gate.

  export <chat.jsonl|blob.json|journal.jsonl> --out <queue.jsonl>
      Read drift samples from an ST chat file (header chat_metadata), a stored blob or so-state JSON. A session journal
      carries no request text, so it only reports judge row counts per use.
  export --live --out <queue.jsonl>      Read the open chat's blob from the page (shared or lane browser).
  export --goldens <use> --limit <n> --out <queue.jsonl>
      Build items from a use's recorded golden calls (fixture inputs, recorded answers): measures the reference rater.
  relabel <queue.jsonl> [--sol] [--limit n] [--uses a,b] [--concurrency 2] [--model ${SOL_MODEL}] --out <report.json>
      Reference per item: a golden call with the identical request when one exists, else Sol through opencode (--sol).
      Prints agreement per use against its floor; a use below floor is listed for the owner.

Write outputs to a private place (the session evidence dir or the debug dir): samples hold chat text.`;

const flag = (args: string[], name: string): string | null => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : null;
};

const writeJsonl = (path: string, items: DriftItem[]) => {
  mkdirSync(dirname(resolve(path)), { recursive: true });
  writeFileSync(path, items.map((item) => JSON.stringify(item)).join('\n') + (items.length ? '\n' : ''), 'utf-8');
};

async function liveSource(): Promise<string> {
  const { withST, commonConnectOptions } = await import('./lib/cli.mts');
  const { evaluateInST } = await import('./lib/evaluate.mts');
  return withST(async (page) => evaluateInST(page, () => {
    const ctx = (globalThis as any).SillyTavern.getContext();
    return JSON.stringify(ctx.chatMetadata?.story_orchestrator ?? null);
  }), commonConnectOptions());
}

async function exportCmd(args: string[]): Promise<number> {
  const out = flag(args, '--out');
  if (!out) throw new Error('export needs --out <queue.jsonl>');
  const goldenUse = flag(args, '--goldens');
  if (goldenUse) {
    const fixture = USE_FIXTURE[goldenUse];
    if (!fixture) throw new Error(`no golden fixture for use ${goldenUse}; known: ${Object.keys(USE_FIXTURE).join(', ')}`);
    const items = goldenItems(loadGoldenCalls(GOLDENS), fixture, goldenUse, Number(flag(args, '--limit') ?? 8));
    writeJsonl(out, items);
    console.log(`goldens ${goldenUse} (${fixture}): ${items.length} items -> ${out}`);
    return items.length ? 0 : 1;
  }
  const path = args.find((arg, index) => !arg.startsWith('--') && !['--out', '--limit'].includes(args[index - 1] ?? ''));
  const text = args.includes('--live') ? await liveSource() : path ? readFileSync(path, 'utf-8') : null;
  if (text === null) throw new Error('export needs a file or --live');
  const first = readDriftSource(text);
  const source = first.kind === 'journal' ? readDriftSource(dedupeJournalText(text)) : first;
  if (source.kind === 'journal' && source.journal) {
    const { rows, withAnswers, withRequest, byUse } = source.journal;
    console.log(`journal: ${rows} judge rows, ${withAnswers} with summarized answers, ${withRequest} with the request; drift samples: ${source.items.length}`);
    console.log(Object.entries(byUse).sort((left, right) => right[1] - left[1]).map(([use, count]) => `${use} ${count}`).join(', '));
    if (!withRequest) console.log('No request text in this journal: nothing to re-label. The first real sample needs judge.driftSample on during play, then export from the chat.');
  }
  writeJsonl(out, source.items);
  console.log(`${source.kind}: ${source.items.length} drift samples, ${source.tooLarge} picked but too large -> ${out}`);
  const byUse: Record<string, number> = {};
  for (const item of source.items) byUse[item.use] = (byUse[item.use] ?? 0) + 1;
  if (source.items.length) console.log(Object.entries(byUse).map(([use, count]) => `${use} ${count}`).join(', '));
  return 0;
}

async function relabelCmd(args: string[]): Promise<number> {
  const path = args[0];
  const out = flag(args, '--out');
  if (!path || path.startsWith('--') || !out) throw new Error('relabel needs <queue.jsonl> --out <report.json>');
  const model = flag(args, '--model') ?? SOL_MODEL;
  refuseFastModel(model);
  const uses = flag(args, '--uses')?.split(',').filter(Boolean) ?? null;
  const limit = Number(flag(args, '--limit') ?? Infinity);
  const useSol = args.includes('--sol');
  const items = readDriftSource(readFileSync(path, 'utf-8')).items.filter((item) => !uses || uses.includes(item.use)).slice(0, limit);
  const index = goldenIndex(loadGoldenCalls(GOLDENS));
  const workDir = join(dirname(resolve(out)), 'so-judge-drift-work');
  const verdicts: ItemVerdict[] = await mapLimit(items, Number(flag(args, '--concurrency') ?? 2), async (item) => {
    const golden = item.origin?.startsWith('golden:') ? null : goldenReferences(item, index);
    if (golden) return compareItem(item, golden, 'golden');
    if (!useSol) return compareItem(item, null, 'none');
    try {
      const reply = await withRetry(() => askSolAgent({ id: 'so-judge-drift', system: RATER_SYSTEM }, raterPrompt(item), workDir, undefined, model), 2);
      const verdict = compareItem(item, solReferences(item, parseJsonObject(reply.text)), 'sol');
      console.log(`${item.use} ${item.key.split('|').slice(-2).join('|')}: ${verdict.agreed}/${verdict.total}${verdict.unreadable ? ` (${verdict.unreadable} unreadable)` : ''}`);
      return verdict;
    } catch (error) {
      return { ...compareItem(item, null, 'sol'), error: error instanceof Error ? error.message.slice(0, 200) : String(error) };
    }
  });
  const reports = reportByUse(verdicts, loadFloors(GOLDENS));
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), source: path, reference: useSol ? model : 'goldens only', items: verdicts.length, reports, verdicts }, null, 2), 'utf-8');
  for (const line of formatReport(reports)) console.log(line);
  console.log(`report -> ${out}`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h') {
    console.log(USAGE);
    process.exit(command ? 0 : 1);
  }
  const run = command === 'export' ? exportCmd : command === 'relabel' ? relabelCmd : null;
  if (!run) {
    console.error(USAGE);
    process.exit(1);
  }
  run(args).then((code) => process.exit(code), (error) => { console.error(`Error: ${error instanceof Error ? error.message : String(error)}`); process.exit(1); });
}
