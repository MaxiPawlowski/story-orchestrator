// v3.0 66 stage 3 replay mode commands (fs + model side); so-memory-eval.mts dispatches here with its private-path guards.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { armOf, complete, entriesBefore, type FetchLike, type MemoryEntryJson, type RecordedRead, type RecordedSession, type WireTemplate } from './memoryReplay.mts';
import { scoreAnswers, type EvalSet, type MemoryRow } from './memoryEval.mts';
import { pairedDiff, pilotWindows, promotedIndexes, readKey, readsForWindow, readWindows, replayStore, sceneEndPrompt, sceneEnds, scoreUnion, type ReadWindow, type StoreRow } from './memoryReplayModes.mts';

export interface ModesContext {
  root: string;
  dir: string;
  sessionsRoot: string;
  arg: (name: string) => string | null;
  flag: (name: string) => boolean;
  loadRecorded: (session: string) => RecordedSession;
  journal: (dir: string) => Array<Record<string, any>>;
  assertPrivate: (path: string) => void;
  parser: (options?: Record<string, unknown>) => Promise<(raw: string) => MemoryRow[]>;
  template: (sessions: RecordedSession[]) => WireTemplate | null;
  treeId: () => string;
}

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf-8'));
const writeJson = (path: string, value: unknown) => writeFileSync(path, `${JSON.stringify(value, null, 1)}\n`);

function sessionCache(ctx: ModesContext) {
  const cache = new Map<string, RecordedSession>();
  return (name: string) => {
    if (!cache.has(name)) cache.set(name, ctx.loadRecorded(name));
    return cache.get(name) as RecordedSession;
  };
}

/** The recorded read windows covering the eval windows' labelled messages (S3-1, 66 §9.5.4), optionally a spread pilot. */
function plannedReads(ctx: ModesContext, set: EvalSet): { windows: EvalSet['windows']; reads: ReadWindow[] } {
  const only = (ctx.arg('--items') ?? '').split(',').filter(Boolean);
  const all = set.windows.filter((window) => !only.length || only.includes(window.item));
  const windows = ctx.arg('--pilot') ? pilotWindows(all, Number(ctx.arg('--pilot'))) : all;
  const bySession = new Map<string, ReadWindow[]>();
  const reads = new Map<string, ReadWindow>();
  for (const window of windows) {
    if (!bySession.has(window.session)) bySession.set(window.session, readWindows(window.session, ctx.journal(join(ctx.sessionsRoot, window.session))));
    const messages = [...set.facts, ...set.negatives].filter((label) => label.item === window.item).map((label) => label.messageId);
    for (const read of readsForWindow(bySession.get(window.session) ?? [], messages)) reads.set(readKey(read), read);
  }
  return { windows, reads: [...reads.values()] };
}

const asRecorded = (session: RecordedSession, read: ReadWindow): RecordedRead => {
  const match = session.reads.find((recorded) => recorded.window.from === read.window.from && recorded.window.to === read.window.to && Math.abs(recorded.at - read.at) < 1000);
  return match ?? { index: read.index, at: read.at, startedAt: read.at, messageId: read.messageId, reason: 'recorded-window', window: read.window, scope: read.scope, judged: [], prompt: '', rawResponse: null };
};

export async function replayRecordedCmd(ctx: ModesContext) {
  const arm = armOf(ctx.arg('--arm') ?? 'control');
  if (!arm.model) throw new Error(`arm ${arm.id} makes no model call`);
  const endpoint = ctx.arg('--endpoint');
  if (!endpoint && !ctx.flag('--plan')) throw new Error('--endpoint <url> is required (or --plan to list the reads only)');
  const set = readJson(join(ctx.dir, 'set.json')) as EvalSet;
  const { windows, reads } = plannedReads(ctx, set);
  const plan = { windows: windows.length, reads: reads.length, sessions: new Set(reads.map((read) => read.session)).size };
  if (ctx.flag('--plan')) { console.log(JSON.stringify(plan, null, 2)); return; }
  const run = ctx.arg('--run') ?? `rw-${arm.id}-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const runDir = join(ctx.dir, 'runs', run);
  ctx.assertPrivate(runDir);
  mkdirSync(runDir, { recursive: true });
  const { loadProduct } = await import('./memoryReplayProduct.mts');
  const product = await loadProduct();
  const sessionOf = sessionCache(ctx);
  const template = ctx.template([...new Set(set.windows.map((window) => window.session))].map(sessionOf));
  if (!template) throw new Error('no wire template');
  const meta = { mode: 'recorded-windows', arm: arm.id, parse: arm.parse, endpoint, head: ctx.treeId(), ...plan, items: windows.map((window) => window.item), reads, startedAt: new Date().toISOString(), done: 0, skipped: 0, lengthCut: 0, finishes: {} as Record<string, Record<string, string>>, errors: [] as Array<{ read: string; error: string }> };
  for (const read of reads) {
    const key = readKey(read);
    const answer = join(runDir, `${key}.response.txt`);
    if (existsSync(answer)) { meta.skipped += 1; continue; }
    try {
      const session = sessionOf(read.session);
      const result = await arm.run({
        inputs: product.readInputsFor(session, asRecorded(session, read)),
        build: async (inputs) => (await product.buildRead(inputs)).prompt,
        call: (_pass, prompt) => complete(endpoint as string, template, prompt, fetch as unknown as FetchLike),
        clean: product.clean,
        sources: product.sources,
      });
      result.passes.forEach((pass) => { writeFileSync(join(runDir, `${key}.${pass.pass}.prompt.txt`), pass.prompt); writeFileSync(join(runDir, `${key}.${pass.pass}.response.txt`), pass.response); });
      writeFileSync(answer, result.answer);
      meta.done += 1;
      meta.finishes[key] = Object.fromEntries(result.passes.map((pass) => [pass.pass, pass.finish]));
      if (result.passes.some((pass) => pass.finish === 'length')) meta.lengthCut += 1;
    } catch (error) {
      meta.errors.push({ read: key, error: error instanceof Error ? error.message : String(error) });
    }
    writeJson(join(runDir, 'run.json'), { ...meta, updatedAt: new Date().toISOString() });
  }
  writeJson(join(runDir, 'run.json'), { ...meta, finishedAt: new Date().toISOString() });
  console.log(JSON.stringify({ run, arm: arm.id, ...plan, done: meta.done, skipped: meta.skipped, errors: meta.errors.length }, null, 2));
}

async function unionScore(ctx: ModesContext, runDir: string, set: EvalSet) {
  const meta = readJson(join(runDir, 'run.json'));
  const parse = await ctx.parser({ ...(meta.parse ?? {}), ...(ctx.flag('--perm') ? { permanentFacts: true } : {}) });
  const items = new Set<string>(meta.items);
  const scoped = { ...set, windows: set.windows.filter((window) => items.has(window.item)), facts: set.facts.filter((label) => items.has(label.item)), negatives: set.negatives.filter((label) => items.has(label.item)) };
  const rowsOf = (read: ReadWindow) => (existsSync(join(runDir, `${readKey(read)}.response.txt`)) ? parse(readFileSync(join(runDir, `${readKey(read)}.response.txt`), 'utf-8')) : null);
  return { scoped, score: scoreUnion(scoped, meta.reads as ReadWindow[], rowsOf) };
}

/** S3-1 score: per label, the union of the answers of the reads covering its message; with --against, the paired comparison. */
export async function scoreRecordedWindowsCmd(ctx: ModesContext, runDir: string) {
  const set = readJson(join(ctx.dir, 'set.json')) as EvalSet;
  const a = await unionScore(ctx, runDir, set);
  const against = ctx.arg('--against');
  const out: Record<string, unknown> = { run: runDir, perm: ctx.flag('--perm'), headline: a.score.headline, facts: a.score.facts, negatives: a.score.negatives, uncovered: a.score.uncovered, uncoveredDurable: a.score.uncoveredDurable };
  if (against) {
    const b = await unionScore(ctx, resolve(against), set);
    const durable = a.scoped.facts.filter((label) => label.durable);
    const hit = (score: typeof a.score, key: 'factsTier' | 'anyTier') => (id: string) => Boolean(score.perLabel.find((row) => row.id === id)?.[key]);
    out.against = { run: against, headline: pairedDiff(durable, hit(a.score, 'factsTier'), hit(b.score, 'factsTier')), anyTier: pairedDiff(a.scoped.facts, hit(a.score, 'anyTier'), hit(b.score, 'anyTier')), negativesB: b.score.negatives };
  }
  const target = ctx.arg('--out') ?? join(runDir, `score-union${ctx.flag('--perm') ? '-perm' : ''}.json`);
  ctx.assertPrivate(resolve(target));
  writeJson(target, out);
  console.log(JSON.stringify(out, null, 2));
}

const toRow = (entry: MemoryEntryJson, tier = entry.tier): MemoryRow => ({ text: entry.text, tier, type: entry.type, characterId: entry.characterId, state: 'live' });

/** S3-6 scene-end promotion: at each recorded scene end, one call picks session rows (ids only) to promote; output per end. */
export async function replaySceneEndCmd(ctx: ModesContext) {
  const set = readJson(join(ctx.dir, 'set.json')) as EvalSet;
  const endpoint = ctx.arg('--endpoint');
  const only = (ctx.arg('--sessions') ?? '').split(',').filter(Boolean);
  const names = [...new Set(set.windows.map((window) => window.session))].filter((name) => !only.length || only.includes(name));
  const { loadProduct } = await import('./memoryReplayProduct.mts');
  const product = await loadProduct();
  const sessionOf = sessionCache(ctx);
  const template = endpoint ? ctx.template(names.map(sessionOf)) : null;
  if (endpoint && !template) throw new Error('no wire template');
  const run = ctx.arg('--run') ?? `se-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const runDir = join(ctx.dir, 'runs', run);
  ctx.assertPrivate(runDir);
  mkdirSync(runDir, { recursive: true });
  const ends = [];
  for (const name of names) {
    const session = sessionOf(name);
    const clock = product.clockOf(session);
    for (const end of sceneEnds(name, session.memory.entries, (row) => clock.entryAt(row as MemoryEntryJson)).slice(0, Number(ctx.arg('--limit') ?? Infinity))) {
      const held = product.heldAt(session, Number(session.memory.entries.find((row) => row.id === end.summaryId)?.createdAt ?? 0), end.at);
      const offered = entriesBefore(session.memory, clock, end.at).filter((row) => row.tier === 'session_details' && row.provenance?.validity !== 'source-removed' && !row.supersededBy && !row.characterId
        && typeof row.messageId === 'number' && row.messageId >= end.from && row.messageId <= end.to && !(held.length && product.keptFrom(row.text, held, null)));
      const prompt = sceneEndPrompt(offered, product.transcriptAt(session, end.to, end.to - end.from + 1));
      const reply = offered.length && endpoint ? (await complete(endpoint, template as WireTemplate, prompt, fetch as unknown as FetchLike)).text : '';
      const promoted = promotedIndexes(reply, offered.length, product.clean).map((index) => offered[index].id);
      ends.push({ ...end, offered: offered.map((row) => row.id), prompt, reply, promoted });
    }
  }
  writeJson(join(runDir, 'scene-end.json'), { mode: 'scene-end', endpoint, head: ctx.treeId(), sessions: names, ends });
  console.log(JSON.stringify({ run, sessions: names.length, ends: ends.length, offered: ends.reduce((sum, end) => sum + end.offered.length, 0), promoted: ends.reduce((sum, end) => sum + end.promoted.length, 0), called: Boolean(endpoint) }, null, 2));
}

/** End-store headline: every session's final stored rows (R-perm re-tier with --perm), plus the run's promotions into the facts tier. */
export async function scoreSceneEndCmd(ctx: ModesContext, runDir: string) {
  const set = readJson(join(ctx.dir, 'set.json')) as EvalSet;
  const data = readJson(join(runDir, 'scene-end.json'));
  const sessionOf = sessionCache(ctx);
  const promoted = new Set<string>(data.ends.flatMap((end: { promoted: string[] }) => end.promoted));
  const perm = ctx.flag('--perm');
  const tierOf = (row: MemoryEntryJson) => (perm && row.tier === 'session_details' && row.expiration === 'permanent' ? 'facts' : row.tier);
  const store = (withPromotions: boolean) => new Map(set.windows.filter((window) => data.sessions.includes(window.session)).map((window) => {
    const live = sessionOf(window.session).memory.entries.filter((row) => !row.supersededBy && row.provenance?.validity !== 'source-removed');
    return [window.item, live.map((row) => toRow(row, withPromotions && promoted.has(row.id) ? 'facts' : tierOf(row)))];
  }));
  const scoped = { ...set, windows: set.windows.filter((window) => data.sessions.includes(window.session)) };
  scoped.facts = set.facts.filter((label) => scoped.windows.some((window) => window.item === label.item));
  scoped.negatives = set.negatives.filter((label) => scoped.windows.some((window) => window.item === label.item));
  const base = scoreAnswers(scoped, store(false));
  const arm = scoreAnswers(scoped, store(true));
  const durable = scoped.facts.filter((label) => label.durable);
  const hit = (score: typeof base) => (id: string) => Boolean(score.perLabel.find((row) => row.id === id)?.factsTier);
  const out = { run: runDir, perm, promoted: promoted.size, base: { headline: base.headline, negatives: base.negatives }, arm: { headline: arm.headline, negatives: arm.negatives }, headline: pairedDiff(durable, hit(arm), hit(base)) };
  ctx.assertPrivate(join(runDir, 'score.json'));
  writeJson(join(runDir, `score${perm ? '-perm' : ''}.json`), out);
  console.log(JSON.stringify(out, null, 2));
}

/** C4/K5 store eviction replay over every recorded session (or --sessions), through the product's add + retention eviction + archive recall. */
export async function storeReplayCmd(ctx: ModesContext) {
  register(pathToFileURL(join(ctx.root, 'scripts/spike/typesafe/lib/loader.mts')).href);
  const memory = await import(pathToFileURL(join(ctx.root, 'src/memory/index.ts')).href);
  const recall = await import(pathToFileURL(join(ctx.root, 'src/memory/archiveRecall.ts')).href);
  const { loadProduct } = await import('./memoryReplayProduct.mts');
  const product = await loadProduct();
  const only = (ctx.arg('--sessions') ?? '').split(',').filter(Boolean);
  const names = only.length ? only : readdirSync(ctx.sessionsRoot).filter((tier) => /^T\d$/.test(tier)).flatMap((tier) => readdirSync(join(ctx.sessionsRoot, tier), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && readdirSync(join(ctx.sessionsRoot, tier, entry.name)).some((file) => file.startsWith('runtime-')) && readdirSync(join(ctx.sessionsRoot, tier, entry.name)).some((file) => file.startsWith('chat-full-'))).map((entry) => `${tier}/${entry.name}`));
  const perm = ctx.flag('--perm');
  const caps = { facts: memory.DEFAULT_TIER_BUDGETS.facts, session_details: memory.DEFAULT_TIER_BUDGETS.session_details };
  const ops = {
    add: (entries: StoreRow[], incoming: StoreRow[], range: { from: number; to: number }) => memory.addMemoryEntries({ entries, excluded: [], writeLog: [] }, incoming, range).state.entries,
    evict: (entries: StoreRow[], tier: string, cap: number, at: { messageId: number; boundary: number }) => memory.evictWeakest({ entries, excluded: [], writeLog: [] }, tier, cap, at).entries,
    isEvicted: (entry: StoreRow) => memory.isEvicted(entry),
    recall: (entries: StoreRow[], query: string, entity: string, boundary: number) => recall.selectRecall(recall.recallCandidates(entries, query), [], { boundary, turnText: query, turnEntities: [entity] }, { limit: recall.RECALL_LIMIT })
      .map((line: { entryId: string }) => line.entryId),
  };
  const retier = (row: StoreRow) => (perm && row.tier === 'session_details' && row.expiration === 'permanent' ? { ...row, tier: 'facts' } : row);
  const perSession = [];
  for (const name of names) {
    let session: RecordedSession;
    try { session = ctx.loadRecorded(name); } catch { continue; }
    const clock = product.clockOf(session);
    const seen = new Set<string>();
    const stream = [...session.memory.entries, ...session.memory.derived.flatMap((record) => record.removed ?? [])]
      .filter((row) => !seen.has(row.id) && seen.add(row.id) && ['facts', 'session_details'].includes(row.tier) && row.provenance?.validity !== 'source-removed')
      .map((row) => { const { foldedInto: _f, evictedAt: _e, supersededBy: _s, supersededAt: _a, usedAt: _u, ...rest } = row; return { row: { entities: [], activationTriggers: [], ...rest } as StoreRow, boundary: Number(row.createdAt ?? 0), t: clock.entryAt(row) }; })
      .sort((a, b) => a.t - b.t);
    const result = replayStore(stream, ops, caps, retier);
    perSession.push({ session: name, ...result });
  }
  const sum = (pick: (row: (typeof perSession)[number]) => number) => perSession.reduce((total, row) => total + pick(row), 0);
  const summary = { perm, sessions: perSession.length, sessionsWithEvictions: perSession.filter((row) => row.facts.evicted > 0).length, writes: sum((row) => row.writes), factsWritten: sum((row) => row.facts.written),
    evicted: sum((row) => row.facts.evicted), archived: sum((row) => row.facts.archived), lost: sum((row) => row.facts.lost), eligible: sum((row) => row.facts.eligible), recalled: sum((row) => row.facts.recalled),
    recallAt4: sum((row) => row.facts.eligible) ? Number((sum((row) => row.facts.recalled) / sum((row) => row.facts.eligible)).toFixed(3)) : null };
  const target = ctx.arg('--out') ?? join(ctx.dir, `store-replay${perm ? '-perm' : ''}.json`);
  ctx.assertPrivate(resolve(target));
  writeJson(target, { mode: 'store-replay', head: ctx.treeId(), summary, perSession });
  console.log(JSON.stringify(summary, null, 2));
}
