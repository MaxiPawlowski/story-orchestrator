// v3.0 66 instrument fix: CLI side of the semantic scorer and the window-start context check (so-memory-eval.mts dispatches here).
// Every output is private (the evidence tree); the TypeSafe cache goes there too (SO_DEBUG_DIR).

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { rowStates, scoreAnswers, type EvalSet, type FactLabel, type MemoryRow } from './memoryEval.mts';
import { agreement, chooseThreshold, floorVerdict, lenientStates, majority, notesOf, readSemantic, semanticAgreement, semanticRequest, SEMANTIC_FLOOR, SEMANTIC_QUESTION_VERSION, SEMANTIC_SCHEMA, splitOf, type SemanticTier, type TruthRow } from './memoryEvalSemantic.mts';
import { pairedDiff } from './memoryReplayModes.mts';
import type { ModesContext } from './memoryReplayModesCli.mts';
import type { RecordedSession } from './memoryReplay.mts';

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf-8'));
const writeJson = (path: string, value: unknown) => writeFileSync(path, `${JSON.stringify(value, null, 1)}\n`);
const outDir = (ctx: ModesContext) => {
  const dir = join(ctx.dir, 'instr-fix');
  ctx.assertPrivate(dir);
  mkdirSync(dir, { recursive: true });
  return dir;
};
const runDirOf = (ctx: ModesContext, name: string) => (existsSync(name) ? resolve(name) : join(ctx.dir, 'runs', name));

async function typesafe(ctx: ModesContext) {
  process.env.SO_DEBUG_DIR ??= join(outDir(ctx), 'debug');
  const client = await import('../../spike/typesafe/lib/client.mts');
  client.configureClient({ dry: ctx.flag('--dry'), concurrency: 4 });
  if (!client.isDryRun() && !client.hasKey()) throw new Error('no TypeSafe key (~/.typesafe/api-key/.env); pass --dry for plumbing');
  return client;
}

async function runRows(ctx: ModesContext, runDir: string, set: EvalSet, perm: boolean): Promise<Map<string, MemoryRow[]>> {
  const meta = existsSync(join(runDir, 'run.json')) ? readJson(join(runDir, 'run.json')) : {};
  const parse = await ctx.parser({ ...(meta.parse ?? {}), ...(perm ? { permanentFacts: true } : {}) });
  const rows = new Map<string, MemoryRow[]>();
  for (const window of set.windows) {
    const path = join(runDir, `${window.item}.response.txt`);
    if (existsSync(path)) rows.set(window.item, parse(readFileSync(path, 'utf-8')));
  }
  return rows;
}

type Client = Awaited<ReturnType<typeof typesafe>>;

/** p per (label, tier) for the given labels of one answer: one request per tier, all labels of the answer in it. */
async function semanticFor(client: Client, tag: string, rows: readonly MemoryRow[], labels: readonly Pick<FactLabel, 'id' | 'fact'>[]) {
  const out = new Map<string, { any: number | null; facts: number | null }>(labels.map((label) => [label.id, { any: 0, facts: 0 }]));
  let calls = 0;
  for (const tier of ['any', 'facts'] as const) {
    const request = semanticRequest(notesOf(rows, tier), labels.map((label) => label.fact));
    if (!request) continue;
    const record = await client.systemOne(request as never, { tag: `${tag}:${tier}` });
    calls += 1;
    readSemantic(record.answers as never, labels.length).forEach((p, index) => { (out.get(labels[index].id) as { any: number | null; facts: number | null })[tier] = p; });
  }
  return { p: out, calls };
}

/** Truth rows from the instrument audit's Sol checks: `<dir>|arm=run,arm=run` (runs for samples without a run field). */
function truthCmd(ctx: ModesContext) {
  const set = readJson(join(ctx.dir, 'set.json')) as EvalSet;
  const itemOf = new Map(set.facts.map((label) => [label.id, label.item]));
  const sources = (ctx.arg('--from') ?? '').split(';').filter(Boolean);
  if (!sources.length) throw new Error('--from "<dir>[|arm=run,...];<dir>..." is required');
  const rows = new Map<string, Record<string, unknown>>();
  let conflicts = 0;
  for (const source of sources) {
    const [dir, spec = ''] = source.split('|');
    const runs = Object.fromEntries(spec.split(',').filter(Boolean).map((pair) => pair.split('=')));
    const sample = readJson(join(dir, 'sample.json')).items as Array<{ key: string; arm: string; run?: string; label: string; lines: Array<{ tier: string }> }>;
    const answers = new Map(readdirSync(dir).filter((name) => /^pack-\d+\.answer\.txt$/.test(name)).flatMap((name) => {
      const text = readFileSync(join(dir, name), 'utf-8');
      return (JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).items ?? []) as Array<{ key: string; states?: string; lines?: number[] }>;
    }).map((answer) => [answer.key, answer]));
    for (const item of sample) {
      const answer = answers.get(item.key);
      const run = item.run ?? runs[item.arm];
      if (!answer || !run) continue;
      const cited = (answer.lines ?? []).map((n) => item.lines[n - 1]).filter(Boolean);
      const row = { label: item.label, arm: item.arm, run, item: itemOf.get(item.label), split: splitOf(item.label), truthAny: answer.states === 'yes', truthFacts: answer.states === 'yes' && cited.some((line) => line.tier === 'facts') };
      const key = `${row.label}|${run}`;
      if (rows.has(key)) { if (rows.get(key)?.truthAny !== row.truthAny) conflicts += 1; continue; }
      rows.set(key, row);
    }
  }
  const items = [...rows.values()];
  const out = join(outDir(ctx), `${ctx.arg('--name') ?? 'truth'}.json`);
  writeJson(out, { schema: SEMANTIC_SCHEMA, kind: 'semantic-truth', sources: sources.map((source) => basename(source.split('|')[0])), conflicts, items });
  const count = (split: string, key: 'truthAny' | 'truthFacts') => items.filter((row) => row.split === split && row[key]).length;
  console.log(JSON.stringify({ items: items.length, conflicts, labels: new Set(items.map((row) => row.label)).size, dev: items.filter((row) => row.split === 'dev').length, held: items.filter((row) => row.split === 'held').length,
    positives: { devAny: count('dev', 'truthAny'), devFacts: count('dev', 'truthFacts'), heldAny: count('held', 'truthAny'), heldFacts: count('held', 'truthFacts') } }, null, 2));
}

async function validateCmd(ctx: ModesContext) {
  const set = readJson(join(ctx.dir, 'set.json')) as EvalSet;
  type Truth = { label: string; arm: string; run: string; item: string; split: 'dev' | 'held'; truthAny: boolean; truthFacts: boolean };
  const devFile = readJson(ctx.arg('--truth') ?? join(outDir(ctx), 'truth.json')).items as Truth[];
  const heldPath = ctx.arg('--held');
  const truth = heldPath ? [...devFile.map((row) => ({ ...row, split: 'dev' as const })), ...(readJson(heldPath).items as Truth[]).map((row) => ({ ...row, split: 'held' as const }))] : devFile;
  const client = await typesafe(ctx);
  const labelOf = new Map(set.facts.map((label) => [label.id, label]));
  const rowsByRun = new Map<string, Map<string, MemoryRow[]>>();
  const rows: Array<TruthRow & { run: string; matcherAny: boolean; matcherFacts: boolean; lenientAny: boolean; lenientFacts: boolean; crossAny: boolean; crossFacts: boolean }> = [];
  let calls = 0;
  for (const run of [...new Set(truth.map((row) => row.run))]) {
    rowsByRun.set(run, await runRows(ctx, runDirOf(ctx, run), set, false));
    const answers = rowsByRun.get(run) as Map<string, MemoryRow[]>;
    for (const item of [...new Set(truth.filter((row) => row.run === run).map((row) => row.item))]) {
      const mine = truth.filter((row) => row.run === run && row.item === item);
      const answer = answers.get(item);
      if (!answer) throw new Error(`${run}: no answer for ${item}`);
      const labels = mine.map((row) => labelOf.get(row.label) as FactLabel);
      const semantic = await semanticFor(client, `validate:${run}:${item}`, answer, labels);
      calls += semantic.calls;
      const matcher = scoreAnswers({ facts: labels, negatives: [] }, new Map([[item, answer]])).perLabel;
      for (const row of mine) {
        const label = labelOf.get(row.label) as FactLabel;
        const notes = (tier: SemanticTier) => notesOf(answer, tier);
        const p = semantic.p.get(row.label) ?? { any: null, facts: null };
        const m = matcher.find((entry) => entry.id === row.label);
        rows.push({ label: row.label, arm: row.arm, run, split: row.split, truthAny: row.truthAny, truthFacts: row.truthFacts, pAny: p.any, pFacts: p.facts,
          matcherAny: Boolean(m?.anyTier), matcherFacts: Boolean(m?.factsTier),
          lenientAny: lenientStates(notes('any'), label.needles), lenientFacts: lenientStates(notes('facts'), label.needles),
          crossAny: lenientStates(notes('any'), label.needles, { crossRow: true }), crossFacts: lenientStates(notes('facts'), label.needles, { crossRow: true }) });
      }
    }
  }
  const dev = rows.filter((row) => row.split === 'dev');
  const held = rows.filter((row) => row.split === 'held');
  const { threshold, table } = chooseThreshold(dev);
  const lexical = (subset: typeof rows, key: 'matcher' | 'lenient' | 'cross') => ({
    any: agreement(subset.map((row) => ({ truth: row.truthAny, hit: row[`${key}Any`] }))),
    facts: agreement(subset.map((row) => ({ truth: row.truthFacts, hit: row[`${key}Facts`] }))),
  });
  const matcherHeld = lexical(held, 'matcher');
  const verdict = floorVerdict(held, threshold, { any: matcherHeld.any.recall, facts: matcherHeld.facts.recall });
  const byArm = (subset: typeof rows) => Object.fromEntries([...new Set(subset.map((row) => row.arm))].map((arm) => [arm, threshold === null ? null : {
    any: semanticAgreement(subset.filter((row) => row.arm === arm), 'any', threshold), facts: semanticAgreement(subset.filter((row) => row.arm === arm), 'facts', threshold) }]));
  const summary = {
    model: client.MODEL, question: SEMANTIC_QUESTION_VERSION, heldFrom: heldPath ? basename(heldPath) : 'split of --truth', dry: client.isDryRun(), calls, items: rows.length, devItems: dev.length, heldItems: held.length, floor: SEMANTIC_FLOOR, threshold, devTable: table,
    held: threshold === null ? null : { any: semanticAgreement(held, 'any', threshold), facts: semanticAgreement(held, 'facts', threshold), byArm: byArm(held) },
    all: threshold === null ? null : { any: semanticAgreement(rows, 'any', threshold), facts: semanticAgreement(rows, 'facts', threshold) },
    matcher: { held: matcherHeld, all: lexical(rows, 'matcher') }, lenient: { held: lexical(held, 'lenient'), all: lexical(rows, 'lenient') }, crossRow: { held: lexical(held, 'cross'), all: lexical(rows, 'cross') },
    verdict,
  };
  writeJson(join(outDir(ctx), `${ctx.arg('--name') ?? 'validate'}${client.isDryRun() ? '-dry' : ''}.json`), { schema: SEMANTIC_SCHEMA, summary, rows });
  console.log(JSON.stringify({ ...summary, devTable: undefined, matcher: { held: { any: matcherHeld.any.recall, facts: matcherHeld.facts.recall } } }, null, 2));
}

const scoreFile = (ctx: ModesContext, runDir: string, perm: boolean) => join(outDir(ctx), 'semantic', `${basename(runDir)}${perm ? '-perm' : ''}.json`);

async function scoreCmd(ctx: ModesContext, runDir: string) {
  const set = readJson(join(ctx.dir, 'set.json')) as EvalSet;
  const perm = ctx.flag('--perm');
  const client = await typesafe(ctx);
  const answers = await runRows(ctx, runDir, set, perm);
  const perLabel: Array<{ id: string; item: string; durable: boolean; pAny: number | null; pFacts: number | null }> = [];
  let calls = 0;
  for (const window of set.windows) {
    const labels = set.facts.filter((label) => label.item === window.item);
    const answer = answers.get(window.item);
    if (!answer || !labels.length) continue;
    const semantic = await semanticFor(client, `score:${basename(runDir)}:${window.item}`, answer, labels);
    calls += semantic.calls;
    for (const label of labels) perLabel.push({ id: label.id, item: label.item, durable: label.durable, pAny: semantic.p.get(label.id)?.any ?? null, pFacts: semantic.p.get(label.id)?.facts ?? null });
  }
  const missing = set.windows.filter((window) => !answers.has(window.item)).map((window) => window.item);
  const out = scoreFile(ctx, runDir, perm);
  mkdirSync(join(outDir(ctx), 'semantic'), { recursive: true });
  writeJson(out, { schema: SEMANTIC_SCHEMA, kind: 'semantic-score', run: basename(runDir), perm, model: client.MODEL, dry: client.isDryRun(), calls, missing, perLabel });
  console.log(JSON.stringify({ run: basename(runDir), perm, dry: client.isDryRun(), calls, labels: perLabel.length, missing: missing.length, nulls: perLabel.filter((row) => row.pAny === null || row.pFacts === null).length }, null, 2));
}

type Hits = Map<string, { facts: boolean; any: boolean }>;

async function hitsOf(ctx: ModesContext, set: EvalSet, runDir: string, perm: boolean, scorer: string, threshold: number): Promise<Hits> {
  if (scorer === 'matcher') {
    const scored = scoreAnswers(set, await runRows(ctx, runDir, set, perm));
    return new Map(scored.perLabel.map((row) => [row.id, { facts: row.factsTier, any: row.anyTier }]));
  }
  if (scorer === 'cross') {
    const answers = await runRows(ctx, runDir, set, perm);
    return new Map(set.facts.map((label) => {
      const rows = answers.get(label.item) ?? [];
      return [label.id, { facts: lenientStates(notesOf(rows, 'facts'), label.needles, { crossRow: true }), any: lenientStates(notesOf(rows, 'any'), label.needles, { crossRow: true }) }];
    }));
  }
  const file = scoreFile(ctx, runDir, perm);
  if (!existsSync(file)) throw new Error(`${file} missing: run semantic-score ${basename(runDir)}${perm ? ' --perm' : ''} first`);
  const scored = readJson(file);
  if (scored.missing?.length) throw new Error(`${basename(runDir)}: ${scored.missing.length} answer(s) missing`);
  return new Map((scored.perLabel as Array<{ id: string; pAny: number | null; pFacts: number | null }>).map((row) => [row.id, { facts: (row.pFacts ?? 0) >= threshold, any: (row.pAny ?? 0) >= threshold }]));
}

async function compareCmd(ctx: ModesContext) {
  const set = readJson(join(ctx.dir, 'set.json')) as EvalSet;
  const [dirsA, dirsB] = process.argv.slice(3).filter((arg, at, all) => !arg.startsWith('--') && !['--scorer', '--threshold', '--exclude', '--label', '--out'].includes(all[at - 1] ?? ''));
  if (!dirsA || !dirsB) throw new Error('semantic-compare <armA runs,comma> <armB runs,comma> [--scorer matcher|semantic] [--threshold t] [--perm|--permA] [--exclude file]');
  const scorer = ctx.arg('--scorer') ?? 'semantic';
  const threshold = Number(ctx.arg('--threshold') ?? NaN);
  if (scorer === 'semantic' && !Number.isFinite(threshold)) throw new Error('--threshold is required for the semantic scorer (the validated one)');
  const excludeFile = ctx.arg('--exclude');
  const excluded = new Set<string>(excludeFile ? (() => { const value = readJson(excludeFile); return Array.isArray(value) ? value : value.leaked ?? value.labels ?? []; })() : []);
  const side = async (dirs: string, perm: boolean) => Promise.all(dirs.split(',').map((dir) => hitsOf(ctx, set, runDirOf(ctx, dir), perm, scorer, threshold)));
  const runsA = await side(dirsA, ctx.flag('--perm') || ctx.flag('--permA'));
  const runsB = await side(dirsB, ctx.flag('--perm'));
  const pick = (runs: Hits[], key: 'facts' | 'any') => runs.map((run) => new Map([...run.entries()].map(([id, hit]) => [id, hit[key]])));
  const labels = set.facts.filter((label) => !excluded.has(label.id));
  const durable = labels.filter((label) => label.durable);
  const session = labels.filter((label) => !label.durable);
  const won = (runs: Hits[], key: 'facts' | 'any') => { const maps = pick(runs, key); return new Set(set.facts.filter((label) => majority(maps, label.id)).map((label) => label.id)); };
  const majorities = { A: { facts: won(runsA, 'facts'), any: won(runsA, 'any') }, B: { facts: won(runsB, 'facts'), any: won(runsB, 'any') } };
  const diff = (subset: FactLabel[], key: 'facts' | 'any') => pairedDiff(subset, (id) => majorities.A[key].has(id), (id) => majorities.B[key].has(id));
  const result = {
    scorer, threshold: scorer === 'semantic' ? threshold : null, perm: ctx.flag('--perm'), permA: ctx.flag('--permA'), A: dirsA.split(','), B: dirsB.split(','), excluded: excluded.size,
    headline: diff(durable, 'facts'), anyTier: diff(labels, 'any'), sessionPromoted: diff(session, 'facts'),
  };
  const out = ctx.arg('--out');
  if (out) { ctx.assertPrivate(resolve(out)); writeJson(resolve(out), result); }
  console.log(JSON.stringify(result, null, 2));
}

const CONTEXT_LINE = { canon: /^(?:Fact|Anchor)\(\d+\): /, stored: /^\[m\d+\] /, arcs: /^\[arc\] / } as const;

/** Context lines of a read prompt (head before the transcript): canon facts, stored memories, open arcs. */
export function contextLines(prompt: string): Record<keyof typeof CONTEXT_LINE, string[]> {
  const head = prompt.split('\nTranscript:')[0].split(/\r?\n/);
  return Object.fromEntries(Object.entries(CONTEXT_LINE).map(([name, pattern]) => [name, head.filter((line) => pattern.test(line)).map((line) => line.replace(pattern, ''))])) as Record<keyof typeof CONTEXT_LINE, string[]>;
}

/** 66 instrument fix check: labels a context line states, with the window END inputs (stage 0-2) and the window START inputs (fixed). */
async function windowContextCmd(ctx: ModesContext) {
  const set = readJson(join(ctx.dir, 'set.json')) as EvalSet;
  const { loadProduct } = await import('./memoryReplayProduct.mts');
  const product = await loadProduct();
  const sessions = new Map<string, RecordedSession>();
  const sessionOf = (name: string) => { if (!sessions.has(name)) sessions.set(name, ctx.loadRecorded(name)); return sessions.get(name) as RecordedSession; };
  const tally = { end: { inContext: 0, durable: 0, fromWindow: 0, durableFromWindow: 0, lines: 0 }, start: { inContext: 0, durable: 0, fromWindow: 0, durableFromWindow: 0, lines: 0 } };
  const perLabel: Array<{ id: string; durable: boolean; end: string[]; start: string[]; endFromWindow: boolean; startFromWindow: boolean }> = [];
  const fromWindow: Record<'end' | 'start', string[]> = { end: [], start: [] };
  for (const window of set.windows) {
    const session = sessionOf(window.session);
    const inWindow = (id: unknown) => typeof id === 'number' && id >= window.from && id <= window.to;
    const sourced = new Set([...session.memory.entries.filter((entry) => inWindow(entry.messageId)).map((entry) => entry.text), ...session.memory.arcs.filter((arc) => inWindow(arc.openedMessageId)).map((arc) => arc.text)]);
    const lines = { end: contextLines((await product.buildRead(product.windowInputsFor(session, window, { context: 'end' }))).prompt), start: contextLines((await product.buildRead(product.windowInputsFor(session, window))).prompt) };
    for (const mode of ['end', 'start'] as const) tally[mode].lines += Object.values(lines[mode]).flat().length;
    for (const label of set.facts.filter((fact) => fact.item === window.item)) {
      const where = (mode: 'end' | 'start') => Object.entries(lines[mode]).filter(([, texts]) => texts.some((text) => rowStates(text, label.needles))).map(([name]) => name);
      const leaked = (mode: 'end' | 'start') => Object.values(lines[mode]).flat().some((text) => rowStates(text, label.needles) && sourced.has(text));
      const row = { id: label.id, durable: label.durable, end: where('end'), start: where('start'), endFromWindow: leaked('end'), startFromWindow: leaked('start') };
      perLabel.push(row);
      for (const mode of ['end', 'start'] as const) {
        if (row[mode].length) { tally[mode].inContext += 1; if (label.durable) tally[mode].durable += 1; }
        if (row[`${mode}FromWindow`]) { tally[mode].fromWindow += 1; fromWindow[mode].push(label.id); if (label.durable) tally[mode].durableFromWindow += 1; }
      }
    }
  }
  writeJson(join(outDir(ctx), 'window-context.json'), { schema: SEMANTIC_SCHEMA, kind: 'window-context', treeId: ctx.treeId(), labels: set.facts.length, tally, fromWindow, perLabel });
  console.log(JSON.stringify({ labels: set.facts.length, durable: set.facts.filter((fact) => fact.durable).length, windows: set.windows.length, ...tally }, null, 2));
}

const FRESH_HEAD = `You check whether a memory extractor's output states a given story fact. Do not spawn sub-agents; answer directly.
For each item you get: FACT (a fact a careful reader took from a roleplay chat), SOURCE (the sentence it came from), and the extractor's numbered OUTPUT LINES for that chat window.
Question per item: does at least one output line state this FACT? Any wording, any detail level, partial paraphrase is fine if the core of the fact is asserted. Answer "no" if the lines only mention the same people/objects without the fact, state it negated or reversed, attribute it to the wrong person, or only as a guess/question.
Reply with exactly one JSON object: {"items":[{"key":"<key>","states":"yes"|"no","lines":[<line numbers that state it, empty if no>],"note":"<= 12 words"}]}. One entry per item, every key.

`;

/**
 * A fresh Sol truth set (66 instrument fix, held-out for wording v2 and the lenient matcher): durable labels not in the audit's truth,
 * seeded order, x the two runs given, shuffled by key, arm hidden; packs of 40 with the audit's question. `--ask` asks Sol per pack.
 */
async function freshCmd(ctx: ModesContext) {
  const set = readJson(join(ctx.dir, 'set.json')) as EvalSet;
  const dir = join(outDir(ctx), ctx.arg('--name') ?? 'fresh');
  mkdirSync(dir, { recursive: true });
  if (!existsSync(join(dir, 'sample.json'))) {
    const used = new Set((readJson(ctx.arg('--truth') ?? join(outDir(ctx), 'truth.json')).items as Array<{ label: string }>).map((row) => row.label));
    const runs = Object.fromEntries((ctx.arg('--runs') ?? '').split(',').filter(Boolean).map((pair) => pair.split('='))) as Record<string, string>;
    if (Object.keys(runs).length < 2) throw new Error('--runs control=<run>,K4a=<run> is required');
    const seed = (value: string) => createHash('sha256').update(`66-instr-fix-fresh|${value}`).digest('hex');
    const labels = set.facts.filter((label) => label.durable && !used.has(label.id)).sort((a, b) => (seed(a.id) < seed(b.id) ? -1 : 1)).slice(0, Number(ctx.arg('--labels') ?? 80));
    const answers = Object.fromEntries(await Promise.all(Object.entries(runs).map(async ([arm, run]) => [arm, await runRows(ctx, runDirOf(ctx, run), set, false)] as const)));
    const items = labels.flatMap((label) => Object.entries(runs).map(([arm, run]) => {
      const lines = (answers[arm].get(label.item) ?? []).filter((row) => row.state !== 'rejected' && !/^epistemic:(?:unaware|believes|suspects|intends)$/.test(row.tier));
      return { key: seed(`item|${arm}|${label.id}`).slice(0, 8), arm, run, label: label.id, fact: label.fact, quote: label.quote, lines: lines.map((row, at) => ({ n: at + 1, text: row.text, tier: row.tier })) };
    })).sort((a, b) => (a.key < b.key ? -1 : 1));
    writeJson(join(dir, 'sample.json'), { items });
    for (let at = 0; at * 40 < items.length; at += 1) {
      writeFileSync(join(dir, `pack-${at + 1}.prompt.txt`), FRESH_HEAD + items.slice(at * 40, at * 40 + 40).map((item) => `=== ITEM ${item.key}\nFACT: ${item.fact}\nSOURCE: ${item.quote}\nOUTPUT LINES:\n${item.lines.map((line) => `[${line.n}] ${line.text}`).join('\n') || '(none)'}`).join('\n\n'));
    }
    console.log(JSON.stringify({ labels: labels.length, items: items.length, packs: Math.ceil(items.length / 40) }, null, 2));
  }
  if (!ctx.flag('--ask')) return;
  const { askSol } = await import('./e0LabelRun.mts');
  for (const name of readdirSync(dir).filter((file) => /^pack-\d+\.prompt\.txt$/.test(file)).sort()) {
    const answer = join(dir, name.replace('.prompt.txt', '.answer.txt'));
    if (existsSync(answer)) continue;
    const work = join(dir, `.work-${name.split('.')[0]}`);
    mkdirSync(work, { recursive: true });
    const started = Date.now();
    const reply = await askSol(readFileSync(join(dir, name), 'utf-8'), work);
    writeFileSync(answer, reply.text);
    console.log(`${name}: ${reply.model}, ${Math.round((Date.now() - started) / 1000)} s, ${reply.text.length} chars`);
  }
}

export const INSTRUMENT_COMMANDS = ['semantic-fresh', 'semantic-truth', 'semantic-validate', 'semantic-score', 'semantic-compare', 'window-context'];

export async function instrumentCmd(ctx: ModesContext, name: string) {
  if (name === 'semantic-truth') truthCmd(ctx);
  else if (name === 'semantic-fresh') await freshCmd(ctx);
  else if (name === 'semantic-validate') await validateCmd(ctx);
  else if (name === 'semantic-score' && process.argv[3]) await scoreCmd(ctx, runDirOf(ctx, process.argv[3]));
  else if (name === 'semantic-compare') await compareCmd(ctx);
  else if (name === 'window-context') await windowContextCmd(ctx);
  else throw new Error(`${name}: missing argument`);
}
