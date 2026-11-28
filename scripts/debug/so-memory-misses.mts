import { register } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { reportRaws, completeRuns, factsMisses, fixtureOf, intentsMisses, parseLoggedReads, READ_MARKER, summarizeMisses, type Miss, type ParsedRead } from './lib/memoryMisses.mts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIX_DIR = join(ROOT, 'test/fixtures');

const USAGE = `Usage: node --experimental-transform-types scripts/debug/so-memory-misses.mts extract <server.log> --out <dir> [--labels a,b] [--last <n>]
       node --experimental-transform-types scripts/debug/so-memory-misses.mts extract-report <live-suite-report.json> --out <dir>
       node --experimental-transform-types scripts/debug/so-memory-misses.mts classify <run-dir>... [--out <file>]

  extract   v3.0 66: the live suite keeps no raw answers in its report; ST's server log does. Finds every read
            ("${READ_MARKER}" in the prompt), maps it to its extractor fixture by transcript, keeps complete suite runs
            (every fixture once, suite order) and writes <dir>/<label>/<fixture>.response.txt (reasoning stripped as the
            product strips it) and .prompt.txt. --last keeps the last n runs; --labels names them (default run1..).
  classify  every facts and intents miss in each run dir, placed by where it was lost (plan 66 taxonomy):
            a-absent, a-delta-only, a-misattributed, a-other-content, a-spurious, b-matcher, b-tier, c-parser, c-guard
            (store guards on an empty store), d-scope, e-fixture. Offline: no ST, no model.`;

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf-8'));
const argValue = (name: string): string | null => {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : null;
};

const fixtureNames = () => readdirSync(FIX_DIR).filter((file) => /^extractor.*\.story\.json$/.test(file)).map((file) => file.replace(/\.story\.json$/, '')).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

async function loadProduct() {
  register(pathToFileURL(join(ROOT, 'scripts/spike/typesafe/lib/loader.mts')).href);
  const load = (path: string) => import(pathToFileURL(join(ROOT, path)).href);
  const [{ buildFixtureRun, fixtureMemoryEntry }, { parseSharedReadResponse, stripReasoningBlocks }, { liveReadTiers }, { addMemoryEntries, createMemoryState }] = await Promise.all([
    load('src/extraction/fixtureRun.ts'), load('src/extraction/parse.ts'), load('src/extraction/liveTiers.ts'), load('src/memory/stores.ts'),
  ]);
  return { buildFixtureRun, fixtureMemoryEntry, parseSharedReadResponse, stripReasoningBlocks, liveReadTiers, addMemoryEntries, createMemoryState };
}

async function extract(logPath: string, out: string) {
  const { stripReasoningBlocks } = await loadProduct();
  const names = fixtureNames();
  const fixtures = names.map((name) => ({ name, transcript: readJson(join(FIX_DIR, `${name}.transcript.json`)) }));
  const reads = parseLoggedReads(readFileSync(logPath, 'utf-8')).filter((read) => read.prompt.includes(READ_MARKER)).map((read) => ({ ...read, fixture: fixtureOf(read.prompt, fixtures) }));
  const last = Number(argValue('--last') ?? 0);
  const runs = completeRuns(reads, names);
  const kept = last > 0 ? runs.slice(-last) : runs;
  const labels = (argValue('--labels') ?? '').split(',').filter(Boolean);
  kept.forEach((run, index) => {
    const dir = join(out, labels[index] ?? `run${index + 1}`);
    mkdirSync(dir, { recursive: true });
    for (const read of run) {
      writeFileSync(join(dir, `${read.fixture}.response.txt`), `${stripReasoningBlocks(read.content)}\n`);
      writeFileSync(join(dir, `${read.fixture}.prompt.txt`), read.prompt);
    }
  });
  console.log(JSON.stringify({ reads: reads.length, unmapped: reads.filter((read) => !read.fixture).length, completeRuns: runs.length, written: kept.length, out }, null, 2));
}

function extractReport(reportPath: string, out: string) {
  const raws = reportRaws(readJson(reportPath));
  mkdirSync(out, { recursive: true });
  for (const { name, raw } of raws) writeFileSync(join(out, `${name}.response.txt`), `${raw}
`);
  console.log(JSON.stringify({ fixtures: raws.length, out }, null, 2));
}

async function classify(dirs: string[]) {
  const product = await loadProduct();
  const misses: Array<Miss & { run: string }> = [];
  const incomplete: Record<string, string[]> = {};
  for (const dir of dirs) {
    for (const name of fixtureNames()) {
      const responsePath = join(dir, `${name}.response.txt`);
      if (!existsSync(responsePath)) { (incomplete[basename(dir)] ??= []).push(name); continue; }
      const expected = readJson(join(FIX_DIR, `${name}.expected.json`));
      if (!expected.facts && !expected.intents) continue;
      const transcript = readJson(join(FIX_DIR, `${name}.transcript.json`)) as Array<{ index: number; speaker: string; text: string; is_user?: boolean }>;
      const spec = expected.spec ?? {};
      const run = product.buildFixtureRun({ story: readJson(join(FIX_DIR, `${name}.story.json`)), transcript, ...spec });
      const raw = readFileSync(responsePath, 'utf-8');
      const parsed = product.parseSharedReadResponse(raw, run.story, spec.blackboard?.values ?? {});
      const tiers = product.liveReadTiers(parsed);
      const window = { from: run.window.from, to: run.window.to };
      const entries = [...parsed.facts.map((fact: { text: string; evidence: string }) => ({ ...fact, tier: 'facts' })), ...parsed.memory]
        .map((row: { tier: string; text: string; evidence: string; characterId?: string }, index: number) => product.fixtureMemoryEntry({ id: `m${index}`, tier: row.tier, text: row.text, evidence: row.evidence, characterId: row.characterId, messageId: window.to }));
      const stored = product.addMemoryEntries(product.createMemoryState(), entries, window);
      const promptPath = join(dir, `${name}.prompt.txt`);
      const prompt = existsSync(promptPath) ? readFileSync(promptPath, 'utf-8') : run.prompt;
      const at = prompt.lastIndexOf('Transcript:');
      const read: ParsedRead = {
        deltas: parsed.deltas.map((entry: { delta: { q: string; v: unknown }; evidence: string }) => ({ q: entry.delta.q, v: entry.delta.v, evidence: entry.evidence })),
        factsTier: tiers.facts, memory: parsed.memory, arcs: parsed.arcs, epistemic: parsed.epistemic, ledger: parsed.ledger, rejected: parsed.rejected,
        guardDropped: stored.discarded.map((entry: { text: string; tier: string }) => ({ text: entry.text, reason: `addMemoryEntries discarded (${entry.tier})` })),
      };
      const context = { fixture: name, raw, parsed: read, promptTranscript: at >= 0 ? prompt.slice(at) : prompt, fixtureTranscript: transcript.map((entry) => entry.text).join('\n') };
      const players = transcript.filter((entry) => entry.is_user === true).map((entry) => entry.speaker);
      for (const miss of [...factsMisses(expected.facts, context), ...intentsMisses(expected.intents, context, players)]) misses.push({ ...miss, run: basename(dir) });
    }
  }
  const report = { kind: 'memory-miss-taxonomy', runs: dirs.map((dir) => basename(dir)), complete: Object.keys(incomplete).length === 0, incomplete, summary: summarizeMisses(misses, dirs.length), misses };
  const out = argValue('--out');
  if (out) {
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(resolve(out), `${JSON.stringify(report, null, 2)}\n`);
  }
  console.log(JSON.stringify({ complete: report.complete, incomplete: Object.fromEntries(Object.entries(incomplete).map(([run, names]) => [run, names.length])), ...report.summary }, null, 2));
  if (!report.complete) process.exitCode = 1;
}

const command = process.argv[2];
const positional = process.argv.slice(3).filter((arg, index, args) => !arg.startsWith('--') && !['--out', '--labels', '--last'].includes(args[index - 1] ?? ''));
if (command === 'extract' && positional[0] && argValue('--out')) await extract(resolve(positional[0]), resolve(argValue('--out') as string));
else if (command === 'extract-report' && positional[0] && argValue('--out')) extractReport(resolve(positional[0]), resolve(argValue('--out') as string));
else if (command === 'classify' && positional.length) await classify(positional.map((dir) => resolve(dir)));
else {
  console.log(USAGE);
  process.exit(command ? 2 : 0);
}
