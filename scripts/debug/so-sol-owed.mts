import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { refusePrivateOutput } from './lib/bundleEntry.mts';
import { askSol, SOL_MODEL, spawnExec, type Exec, type ModelReply } from './lib/e0LabelRun.mts';
import { loadProse } from './lib/proseCorpus.mts';
import { sha256 } from './lib/replyCapture.mts';
import {
  AB_ARM_LABELS, abEntries, abSummary, errorEventOf, checkTurnEntries, checkTurnSummary, commitmentEntries, commitmentSummary, packLeaksOf, packRow, pairSummary, parseAnswer, proposerEntries, proposerSummary,
  PROSE_CATEGORIES, PROSE_FLAGS, proseRepairEntries, reflectionEntries, reflectionSummary, rowOf, seedPairEntries, seedRowsFromLabels, SOL_OWED_ROWS,
  type Entry, type Item, type Labels, type LeakWord, type OwedKey, type OwedPack, type RowId,
} from './lib/solOwed.mts';
import { aggregate, chatRows, summarize } from '../local/rateSeeds.mjs';

const USAGE = `Usage: node scripts/debug/so-sol-owed.mts <pack|rate|unseal> <row> --out <dir> [...]

v3.0 Sol-owed blind ratings (gpu-queue-2026-10-30 §Sol-owed). Rater ${SOL_MODEL} through opencode, never -fast, no fallback.
Output holds chat text: --out must be under test/sessions/ (so-sessions) or outside the repo. Rows: ${SOL_OWED_ROWS.join(', ')}.

  pack 27-w3 --manifest <r2-manifest.json> [--prior <26 rate-R2 ratings.jsonl> --prior-seed 1234]
  pack 59-d2 --record <arm-a record.json>          raw vs src/polish/proseRepair (gaze + dash) on the same replies
  pack 48-reflection --samples <samples.json>      [{source, closed, replies:[{name,text}]}]; options shuffled per item
  pack 49-commitments --record <journey record.json> ...   SP.n kept outputs (results[].kept)
  pack 50-ab --on <record.json> --off <record.json>         kept rows, turns >= 4, arms shuffled together
  pack 50-proposer --record <record.json> ...                kept ask() outputs, first proposal per call
  pack 60-c1 --record <record.json> ...                      kept turns of live-v30-60-c1-check-turn
  rate <row> --out <dir> [--max-calls n] [--model m]         one Sol call per batch; resumes; counts calls in calls.json
  unseal <row> --out <dir>                                   summary.json against the row's floor

Seed: --seed (default sol-owed-1128). The key (key.json) is written next to the pack and never sent.`;

const args = process.argv.slice(2);
const [command, rowId] = args;
const values = (name: string) => args.flatMap((arg, at) => (arg === name && args[at + 1] ? [args[at + 1]] : []));
const value = (name: string, fallback: string | null = null) => values(name)[0] ?? fallback;
const readJson = async (path: string) => JSON.parse(await readFile(path, 'utf-8'));
const writeJson = (path: string, data: unknown) => writeFile(path, `${JSON.stringify(data, null, 1)}\n`, 'utf-8');

async function entriesFor(row: RowId): Promise<{ entries: Entry[]; extra: Record<string, unknown>; words: LeakWord[] }> {
  if (row === '27-w3') {
    const manifest = await readJson(value('--manifest') ?? '');
    const corpus = await readJson(manifest.corpus);
    const prior = value('--prior');
    const priorSeed = Number(value('--prior-seed', '1234'));
    const rowsBySeed = new Map();
    for (const entry of manifest.seeds) {
      rowsBySeed.set(entry.seed, {
        control: chatRows(await readFile(join(entry.control.dir, 'rows.jsonl'), 'utf-8'), entry.control.arm),
        candidate: chatRows(await readFile(join(entry.candidate.dir, 'rows.jsonl'), 'utf-8'), entry.candidate.arm),
      });
    }
    return { entries: seedPairEntries(manifest, corpus, rowsBySeed, prior ? [priorSeed] : []), extra: { manifest: value('--manifest'), prior, priorSeed: prior ? priorSeed : null, seeds: manifest.seeds.map((entry: { seed: number }) => entry.seed) }, words: [manifest.controlArm, manifest.candidateArm, 'ckat'] };
  }
  if (row === '59-d2') {
    const record = await readJson(value('--record') ?? '');
    const kept = (record.steps ?? []).map((step: any) => step.output).find((output: any) => Array.isArray(output?.rows));
    if (!kept) throw new Error('59-d2: the record keeps no chat rows');
    const prose = await loadProse();
    const repair = (text: string) => prose.repairDashes(prose.repairGaze(text).text).text;
    const { entries, replies, identical } = proseRepairEntries(kept.rows, repair);
    return { entries, extra: { record: value('--record'), arm: kept.arm, replies, identical, changed: entries.length, repairVersion: prose.PROSE_REPAIR_VERSION }, words: [] };
  }
  if (row === '48-reflection') return { entries: reflectionEntries(await readJson(value('--samples') ?? ''), value('--seed', 'sol-owed-1128')!), extra: { samples: value('--samples') }, words: ['freed', 'ransomed', 'abandoned'] };
  if (row === '49-commitments') return { entries: commitmentEntries(await Promise.all(values('--record').map(async (path, at) => ({ label: `run${at + 1}`, record: await readJson(path) })))), extra: { records: values('--record') }, words: [] };
  if (row === '50-ab') {
    const on = await Promise.all(values('--on').map(async (path) => ({ arm: 'on' as const, record: await readJson(path) })));
    const off = await Promise.all(values('--off').map(async (path) => ({ arm: 'off' as const, record: await readJson(path) })));
    return { entries: abEntries([...on, ...off]), extra: { on: values('--on'), off: values('--off') }, words: [...AB_ARM_LABELS] };
  }
  if (row === '50-proposer') return { entries: proposerEntries(await Promise.all(values('--record').map(async (path, at) => ({ label: `run${at + 1}`, record: await readJson(path) })))), extra: { records: values('--record') }, words: [] };
  return { entries: checkTurnEntries(await Promise.all(values('--record').map(async (path, at) => ({ label: `run${at + 1}`, record: await readJson(path) })))), extra: { records: values('--record') }, words: [] };
}

async function pack(row: RowId, out: string) {
  const { entries, extra, words } = await entriesFor(row);
  const seed = value('--seed', 'sol-owed-1128')!;
  const { pack: built, key } = packRow(rowOf(row), entries, seed);
  const leaks = packLeaksOf(built, key, words);
  if (leaks.length) throw new Error(`refused, the pack is not blind:\n${leaks.join('\n')}`);
  await mkdir(join(out, 'prompts'), { recursive: true });
  await writeJson(join(out, 'pack.json'), built);
  await writeJson(join(out, 'key.json'), { ...key, extra });
  for (const [at, ids] of built.batches.entries()) await writeFile(join(out, 'prompts', `b${String(at + 1).padStart(2, '0')}.md`), rowOf(row).prompt(ids.map((id) => built.items.find((item) => item.id === id)!)), 'utf-8');
  console.log(JSON.stringify({ row, items: built.items.length, batches: built.batches.length, out, ...extra }, null, 1));
}

const surfacingExec: Exec = async (command, argv, input, env, cwd) => {
  const run = await spawnExec(command, argv, input, env, cwd);
  const event = run.code === 0 ? null : errorEventOf(run.stdout);
  return event ? { ...run, stderr: `${run.stderr}${event}` } : run;
};

async function rate(row: RowId, out: string, ask: (prompt: string, dir: string) => Promise<ModelReply> = (prompt, dir) => askSol(prompt, dir, surfacingExec, value('--model', SOL_MODEL)!)) {
  const built: OwedPack = await readJson(join(out, 'pack.json'));
  if (built.row !== row) throw new Error(`the pack in ${out} is ${built.row}, not ${row}`);
  const model = value('--model', SOL_MODEL)!;
  if (/-fast\b|astra|deepseek/i.test(model)) throw new Error(`refused rater ${model}`);
  const maxCalls = Number(value('--max-calls', '1000'));
  await mkdir(join(out, 'answers'), { recursive: true });
  const callsFile = join(out, 'calls.json');
  const calls = existsSync(callsFile) ? await readJson(callsFile) : { calls: 0, log: [] as unknown[] };
  const work = await mkdtemp(join(tmpdir(), 'so-sol-owed-'));
  let made = 0;
  try {
    for (const [at, ids] of built.batches.entries()) {
      const name = `b${String(at + 1).padStart(2, '0')}`;
      const answerFile = join(out, 'answers', `${name}.json`);
      if (existsSync(answerFile) && !(await readJson(answerFile)).problem) continue;
      if (made >= maxCalls) { console.log(`stopping at --max-calls ${maxCalls}`); break; }
      const items: Item[] = ids.map((id) => built.items.find((item) => item.id === id)!);
      const prompt = await readFile(join(out, 'prompts', `${name}.md`), 'utf-8');
      made += 1;
      calls.calls += 1;
      const started = Date.now();
      let reply: ModelReply | null = null;
      let problem: string | null = null;
      try {
        reply = await ask(prompt, work);
      } catch (error) {
        problem = `rater failed: ${error instanceof Error ? error.message : String(error)}`;
      }
      const labels = reply ? parseAnswer(rowOf(row), reply.text, items) : problem!;
      if (typeof labels === 'string') problem = labels;
      calls.log.push({ batch: name, at: new Date().toISOString(), ms: Date.now() - started, model, ok: !problem });
      await writeJson(answerFile, { batch: name, ids, model: reply?.model ?? model, promptSha256: sha256(prompt), raw: reply?.text ?? null, labels: typeof labels === 'string' ? null : labels, problem });
      await writeJson(callsFile, calls);
      console.log(`${name}: ${problem ?? `${ids.length} labelled`} (${Math.round((Date.now() - started) / 1000)} s)`);
      if (problem && /usage.limit|quota|rate.limit|refus/i.test(problem)) throw new Error(`stopped: ${problem}`);
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  console.log(JSON.stringify({ row, callsThisRun: made, callsTotal: calls.calls }));
}

async function labelsOf(out: string, built: OwedPack): Promise<{ labels: Labels; missing: string[] }> {
  const labels: Labels = {};
  for (const [at] of built.batches.entries()) {
    const file = join(out, 'answers', `b${String(at + 1).padStart(2, '0')}.json`);
    if (!existsSync(file)) continue;
    Object.assign(labels, (await readJson(file)).labels ?? {});
  }
  return { labels, missing: built.items.map((item) => item.id).filter((id) => !(id in labels)) };
}

async function unseal(row: RowId, out: string) {
  const built: OwedPack = await readJson(join(out, 'pack.json'));
  const key: OwedKey & { extra: any } = await readJson(join(out, 'key.json'));
  const { labels, missing } = await labelsOf(out, built);
  const calls = existsSync(join(out, 'calls.json')) ? (await readJson(join(out, 'calls.json'))).calls : 0;
  let summary: Record<string, unknown>;
  if (row === '27-w3') {
    const rows: any[] = seedRowsFromLabels(labels, key);
    for (const id of missing) rows.push({ id: key.items[id].source, seed: key.items[id].seed, index: key.items[id].index, error: 'no verdict' });
    const fresh = summarize([...rows], { label: 'new pairs only', expected: built.items.length });
    if (key.extra.prior) {
      const text = await readFile(key.extra.prior, 'utf-8');
      for (const line of text.split('\n').filter(Boolean)) {
        const prior = JSON.parse(line);
        rows.push({ ...prior, id: `s${key.extra.priorSeed}-${prior.id}`, seed: key.extra.priorSeed, rater: 'codex gpt-6.1-sol (plan 26)' });
      }
    }
    summary = { all: aggregate(rows, { label: 'R2-multiseed', seeds: key.extra.seeds }), fresh, rows };
  } else if (row === '59-d2') {
    const changed = pairSummary(labels, key, PROSE_CATEGORIES, PROSE_FLAGS, { flagAllowance: 2 });
    const scaled = Math.floor((2 * changed.rated) / 25);
    summary = { changedOnly: changed, basis: { prompts: key.extra.replies, identicalUnrated: key.extra.identical, changed: key.extra.changed },
      allPromptsDeltas: Object.fromEntries(Object.entries(changed.means).map(([name, mean]: [string, any]) => [name, +(mean.delta * changed.rated / key.extra.replies).toFixed(3)])),
      flagsScaledPer25: { allowance: scaled, pass: Object.values(changed.flags).every((flag: any) => flag.candidate <= flag.control + scaled) } };
  } else if (row === '48-reflection') summary = reflectionSummary(labels, key);
  else if (row === '49-commitments') summary = commitmentSummary(labels, key);
  else if (row === '50-ab') summary = abSummary(labels, key);
  else if (row === '50-proposer') summary = proposerSummary(labels, key);
  else summary = checkTurnSummary(labels, key);
  const result = { row, floor: rowOf(row).floor, items: built.items.length, labelled: Object.keys(labels).length, missing: missing.length, solCalls: calls, ...summary };
  await writeJson(join(out, 'summary.json'), result);
  const { rows: _rows, ...shown } = result as Record<string, unknown>;
  console.log(JSON.stringify(shown, null, 1));
}

const main = async () => {
  if (!['pack', 'rate', 'unseal'].includes(command ?? '') || !rowId) { console.error(USAGE); process.exit(2); }
  const row = rowOf(rowId).id;
  const outArg = value('--out');
  if (!outArg) throw new Error('--out <dir> is required');
  const out = resolve(outArg);
  refusePrivateOutput(false, out, 'Sol rating');
  if (command === 'pack') await pack(row, out);
  else if (command === 'rate') await rate(row, out);
  else await unseal(row, out);
};

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
