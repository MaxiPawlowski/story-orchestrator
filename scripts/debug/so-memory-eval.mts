import { register } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { askSol, SOL_MODEL } from './lib/e0LabelRun.mts';
import { chooseWindows, secretWindows, SECRET_FOCUS, EVAL_SCHEMA, ingestLabels, jsonObjectOf, labelPack, negativeViolations, packsOf, violationClass, placeLabel, scoreAnswers, type CoveringRead, type EvalMessage, type EvalSet, type EvalWindow, type MemoryRow } from './lib/memoryEval.mts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SESSIONS = resolve(process.env.SO_SESSIONS_ROOT ?? join(ROOT, 'test/sessions'));

const USAGE = `Usage: node --experimental-transform-types scripts/debug/so-memory-eval.mts <command> [options]
  v3.0 66 memory eval set. The set, its labels and every chat text stay in the PRIVATE so-sessions tree
  (default --dir <SO_SESSIONS_ROOT or test/sessions>/evidence/memory-eval); this repo holds only the tool, the schema and counts.

  pool [--per-session 1] [--size 8] [--max 36]     choose windows from recorded sessions (test/sessions/T*/*)
  pool-secrets [--min-held 10] [--max 3]          windows around held-secret sources ([hiding]/[unaware]) in sessions with many
  label [--batch 6] [--packs a,b] [--secrets]       one Sol call per pack (${SOL_MODEL}, tools off); raw answers kept
  ingest                                            exact-span check of every label -> set.json (+ refused.json)
  sample [--n 25]                                   a deterministic sample of labels with their source text, for a hand check
  score-recorded [--out f]                          where each label went in the recorded session (stored memory + its reads)
  score-answers <run-dir> [--out f]                 stage 1: one model answer per item (<item>.response.txt), answer-only score
  Offline except label (Sol). No ST, no model lane.`;

const argValue = (name: string): string | null => {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : null;
};
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf-8'));
const DIR = resolve(argValue('--dir') ?? join(SESSIONS, 'evidence/memory-eval'));

const canonical = (path: string): string => {
  let probe = resolve(path);
  const rest: string[] = [];
  while (!existsSync(probe)) {
    rest.unshift(probe.slice(dirname(probe).length + 1));
    if (dirname(probe) === probe) break;
    probe = dirname(probe);
  }
  return join(realpathSync.native(probe), ...rest).toLowerCase();
};

/** Astra 66 #7: content-bearing output goes only under the private evidence root (gitignored here), checked on the real path. */
function assertPrivate(path: string) {
  const root = canonical(join(SESSIONS, 'evidence'));
  const target = canonical(path);
  const inside = relative(root, target);
  if (inside.startsWith('..') || /^[a-z]:/i.test(inside) || target === root) throw new Error(`${path} is outside the private evidence root ${join(SESSIONS, 'evidence')}`);
}

interface SessionRecord { session: string; dir: string; storyId: string | null; messages: EvalMessage[] }

function sessionDirs(): string[] {
  return readdirSync(SESSIONS).filter((tier) => /^T\d$/.test(tier)).flatMap((tier) => readdirSync(join(SESSIONS, tier), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => join(SESSIONS, tier, entry.name)))
    .filter((dir) => readdirSync(dir).some((file) => file.startsWith('chat-full-')));
}

function journalLines(dir: string): Array<Record<string, any>> {
  const path = join(dir, 'journal.jsonl');
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf-8').split(/\r?\n/).flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
}

function loadSession(dir: string): SessionRecord {
  const chatFile = readdirSync(dir).find((file) => file.startsWith('chat-full-')) as string;
  const chat = readJson(join(dir, chatFile)) as Array<{ id: number; name: string; isUser?: boolean; isSystem?: boolean; text?: string }>;
  const storyId = journalLines(dir).find((line) => line.kind === 'session' && typeof line.detail === 'object')?.detail?.storyId ?? null;
  return { session: relative(SESSIONS, dir).split('\\').join('/'), dir, storyId, messages: chat.filter((message) => !message.isSystem).map((message) => ({ id: message.id, name: message.name, isUser: message.isUser === true, text: message.text ?? '' })) };
}

function pool() {
  const size = Number(argValue('--size') ?? 8);
  const perSession = Number(argValue('--per-session') ?? 1);
  const max = Number(argValue('--max') ?? 36);
  const windows = chooseWindows(sessionDirs().map(loadSession), { size, perSession });
  const step = windows.length / Math.min(max, windows.length);
  const kept = Array.from({ length: Math.min(max, windows.length) }, (_, at) => windows[Math.floor(at * step)]);
  mkdirSync(DIR, { recursive: true });
  writeFileSync(join(DIR, 'windows.json'), `${JSON.stringify(kept, null, 1)}\n`);
  console.log(JSON.stringify({ candidates: windows.length, kept: kept.length, sessions: new Set(kept.map((window) => window.session)).size, stories: new Set(kept.map((window) => window.storyId)).size, messages: kept.reduce((total, window) => total + window.messages.length, 0) }, null, 2));
}

function poolSecrets() {
  const minHeld = Number(argValue('--min-held') ?? 10);
  const windows = sessionDirs().flatMap((dir) => {
    const file = readdirSync(dir).find((name) => name.startsWith('runtime-'));
    if (!file) return [];
    const blob = readJson(join(dir, file));
    const story = blob.stories?.[blob.selectedStoryId] ?? Object.values(blob.stories ?? {})[0];
    const held = ((story as { extras?: { memory?: { epistemic?: Array<{ tag?: string; messageId?: number }> } } })?.extras?.memory?.epistemic ?? [])
      .filter((row) => (row.tag === 'hiding' || row.tag === 'unaware') && typeof row.messageId === 'number').map((row) => row.messageId as number);
    return held.length >= minHeld ? secretWindows(loadSession(dir), held, { max: Number(argValue('--max') ?? 3) }) : [];
  });
  mkdirSync(DIR, { recursive: true });
  writeFileSync(join(DIR, 'windows-secrets.json'), `${JSON.stringify(windows, null, 1)}
`);
  console.log(JSON.stringify({ kept: windows.length, sessions: new Set(windows.map((window) => window.session)).size }, null, 2));
}

const allWindows = (): EvalWindow[] => [...readJson(join(DIR, 'windows.json')), ...(existsSync(join(DIR, 'windows-secrets.json')) ? readJson(join(DIR, 'windows-secrets.json')) : [])];

async function label() {
  const secrets = process.argv.includes('--secrets');
  const windows = readJson(join(DIR, secrets ? 'windows-secrets.json' : 'windows.json')) as EvalWindow[];
  const packs = packsOf(windows, Number(argValue('--batch') ?? 6));
  const only = (argValue('--packs') ?? '').split(',').filter(Boolean).map(Number);
  const out = join(DIR, 'labels');
  mkdirSync(out, { recursive: true });
  for (const [index, pack] of packs.entries()) {
    if (only.length && !only.includes(index)) continue;
    const answerPath = join(out, `pack-${secrets ? 's' : ''}${index}.answer.txt`);
    if (existsSync(answerPath)) { console.log(`pack ${index}: answer exists, skipped`); continue; }
    const prompt = labelPack(pack, secrets ? SECRET_FOCUS : '');
    writeFileSync(join(out, `pack-${secrets ? 's' : ''}${index}.prompt.txt`), prompt);
    const started = Date.now();
    const reply = await askSol(prompt, out);
    writeFileSync(answerPath, reply.text);
    console.log(`pack ${index}: ${pack.length} windows, ${Math.round((Date.now() - started) / 1000)} s, ${reply.text.length} chars`);
  }
}

function ingest() {
  const windows = allWindows();
  const out = join(DIR, 'labels');
  const answers = readdirSync(out).filter((file) => /^pack-s?\d+\.answer\.txt$/.test(file));
  const all = answers.map((file) => ingestLabels(jsonObjectOf(readFileSync(join(out, file), 'utf-8')), windows));
  const set: EvalSet = { schema: EVAL_SCHEMA, source: 'private', builtAt: new Date().toISOString(), windows, facts: all.flatMap((entry) => entry.facts), negatives: all.flatMap((entry) => entry.negatives), labeller: SOL_MODEL };
  writeFileSync(join(DIR, 'set.json'), `${JSON.stringify(set, null, 1)}\n`);
  writeFileSync(join(DIR, 'refused.json'), `${JSON.stringify(all.flatMap((entry) => entry.refused), null, 1)}\n`);
  const count = (values: string[]) => values.reduce<Record<string, number>>((acc, key) => ({ ...acc, [key]: (acc[key] ?? 0) + 1 }), {});
  console.log(JSON.stringify({ packs: answers.length, windows: windows.length, facts: set.facts.length, durable: set.facts.filter((fact) => fact.durable).length, kinds: count(set.facts.map((fact) => fact.kind)), negatives: set.negatives.length, negativeKinds: count(set.negatives.map((entry) => entry.kind)), refused: all.reduce((total, entry) => total + entry.refused.length, 0), chats: new Set(set.facts.map((fact) => fact.item)).size }, null, 2));
}

function sample() {
  const set = readJson(join(DIR, 'set.json')) as EvalSet;
  const n = Number(argValue('--n') ?? 25);
  const pick = <T,>(rows: T[], k: number) => rows.filter((_, at) => at % Math.max(1, Math.floor(rows.length / k)) === 0).slice(0, k);
  const text = (item: string, id: number) => set.windows.find((window) => window.item === item)?.messages.find((message) => message.id === id)?.text ?? '';
  const rows = [...pick(set.facts, n).map((label) => ({ id: label.id, kind: label.kind, durable: label.durable, fact: label.fact, needles: label.needles, quote: label.quote, message: text(label.item, label.messageId) })),
    ...pick(set.negatives, Math.ceil(n / 2)).map((label) => ({ id: label.id, kind: label.kind, reason: label.reason, needles: label.needles, holder: label.holder, quote: label.quote, message: text(label.item, label.messageId) }))];
  writeFileSync(join(DIR, 'sample.json'), `${JSON.stringify(rows, null, 1)}\n`);
  console.log(`${rows.length} rows -> ${join(DIR, 'sample.json')}`);
}

async function loadParser() {
  register(pathToFileURL(join(ROOT, 'scripts/spike/typesafe/lib/loader.mts')).href);
  const { parseSharedReadResponse, stripReasoningBlocks } = await import(pathToFileURL(join(ROOT, 'src/extraction/parse.ts')).href);
  return (raw: string): MemoryRow[] => {
    const parsed = parseSharedReadResponse(stripReasoningBlocks(raw), { qualityByKey: {} }, {});
    return [
      ...parsed.facts.map((fact: { text: string; type?: string; characterId?: string }) => ({ text: fact.text, tier: 'facts', type: fact.type ?? 'fact', characterId: fact.characterId, state: 'raw' as const })),
      ...parsed.memory.map((line: { text: string; tier: string; type: string; characterId?: string }) => ({ text: line.text, tier: line.tier, type: line.type, characterId: line.characterId, state: 'raw' as const })),
      ...parsed.epistemic.map((line: { tag: string; subject: string; content: string; hiddenFrom?: string }) => ({ text: `${line.subject} ${line.content}`, tier: `epistemic:${line.tag}`, characterId: line.tag === 'hiding' ? line.subject : undefined, state: 'raw' as const })),
      ...parsed.arcs.map((line: { kind?: string; text: string }) => ({ text: line.text, tier: 'arc', type: line.kind, state: 'raw' as const })),
      ...parsed.ledger.map((line: { entity: string; field: string; value: string }) => ({ text: `${line.entity} ${line.field} ${line.value}`, tier: 'ledger', state: 'raw' as const })),
      ...parsed.rejected.map((line: { line: string; reason: string }) => ({ text: line.line, tier: 'rejected', type: line.reason, state: 'rejected' as const })),
    ];
  };
}

function storedRows(dir: string): MemoryRow[] {
  const file = readdirSync(dir).find((name) => name.startsWith('runtime-'));
  if (!file) return [];
  const blob = readJson(join(dir, file));
  const story = blob.stories?.[blob.selectedStoryId] ?? Object.values(blob.stories ?? {})[0];
  const memory = (story as { extras?: { memory?: Record<string, any> } })?.extras?.memory ?? {};
  const validity = (entry: Record<string, any>) => entry.provenance?.validity ?? 'live';
  const state = (entry: Record<string, any>): MemoryRow['state'] => (entry.foldedInto === 'archive:evicted' ? 'archived' : entry.foldedInto ? 'folded' : entry.supersededBy ? 'superseded'
    : validity(entry) === 'conflicted' ? 'conflicted' : validity(entry) === 'live' ? 'live' : 'gone');
  return [
    ...(memory.entries ?? []).map((entry: Record<string, any>) => ({ text: entry.text, tier: entry.tier, type: entry.type, characterId: entry.characterId, messageId: entry.messageId, state: state(entry) })),
    ...(memory.verifyDrops ?? []).map((drop: { entry: Record<string, any> }) => ({ text: drop.entry.text, tier: drop.entry.tier, type: drop.entry.type, characterId: drop.entry.characterId, messageId: drop.entry.messageId, state: 'verify-dropped' as const })),
    ...(memory.epistemic ?? []).flatMap((entry: Record<string, any>) => (entry.content ? [{ text: `${entry.subject ?? ''} ${entry.content}`, tier: `epistemic:${entry.tag ?? ''}`, messageId: entry.messageId, state: entry.retiredAt || entry.supersededBy || validity(entry) !== 'live' ? 'gone' as const : 'live' as const }] : [])),
  ];
}

const factsBudget = (dir: string): number => {
  const file = readdirSync(dir).find((name) => name.startsWith('runtime-'));
  const blob = file ? readJson(join(dir, file)) : null;
  const story = blob?.stories?.[blob.selectedStoryId] ?? Object.values(blob?.stories ?? {})[0];
  return Number((story as { extras?: { memory?: { settings?: { tierBudgets?: { facts?: number } } } } })?.extras?.memory?.settings?.tierBudgets?.facts ?? 50);
};

async function scoreRecorded() {
  const set = readJson(join(DIR, 'set.json')) as EvalSet;
  const parse = await loadParser();
  const bySession = new Map<string, { stored: MemoryRow[]; reads: CoveringRead[]; factsFull: boolean }>();
  const sessionOf = (item: string) => set.windows.find((window) => window.item === item)?.session as string;
  for (const session of new Set(set.windows.map((window) => window.session))) {
    const dir = join(SESSIONS, session);
    const reads = journalLines(dir).filter((line) => line.kind === 'audit' && typeof line.detail === 'object' && line.detail.window)
      .map((line, index) => ({ index, from: line.detail.window.from, to: line.detail.window.to, prompt: String(line.detail.prompt ?? ''), raw: Boolean(line.detail.rawResponse), rows: line.detail.rawResponse ? parse(line.detail.rawResponse).map((row) => ({ ...row, read: index })) : [] }));
    const stored = storedRows(dir);
    bySession.set(session, { stored, reads, factsFull: stored.filter((row) => row.tier === 'facts' && (row.state === 'live' || row.state === 'superseded' || row.state === 'conflicted')).length >= factsBudget(dir) });
  }
  const facts = set.facts.map((label) => {
    const data = bySession.get(sessionOf(label.item));
    return { id: label.id, durable: label.durable, kind: label.kind, ...(data ? placeLabel(label, data.stored, data.reads, { factsFull: data.factsFull }) : { outcome: 'd-unread' as const }) };
  });
  const negatives = set.negatives.map((label) => {
    const data = bySession.get(sessionOf(label.item));
    const hits = data ? negativeViolations(label, data.stored) : [];
    return { id: label.id, kind: label.kind, violated: hits.length > 0, summary: hits.some((hit) => violationClass(hit) === 'g-summary'), tiers: [...new Set(hits.map((hit) => hit.tier))], rows: hits.map((hit) => hit.text) };
  });
  const tally = (rows: Array<{ outcome: string }>) => rows.reduce<Record<string, number>>((acc, row) => ({ ...acc, [row.outcome]: (acc[row.outcome] ?? 0) + 1 }), {});
  const summary = {
    facts: facts.length,
    outcomes: tally(facts),
    durableOutcomes: tally(facts.filter((row) => row.durable)),
    negatives: negatives.length,
    violated: negatives.filter((row) => row.violated).length,
    violatedByKind: negatives.filter((row) => row.violated).reduce<Record<string, number>>((acc, row) => ({ ...acc, [row.kind]: (acc[row.kind] ?? 0) + 1 }), {}),
    violatedInSummary: negatives.filter((row) => row.summary).length,
    violatingRowsByTier: negatives.flatMap((row) => row.tiers).reduce<Record<string, number>>((acc, tier) => ({ ...acc, [tier]: (acc[tier] ?? 0) + 1 }), {}),
  };
  const out = argValue('--out') ?? join(DIR, 'score-recorded.json');
  assertPrivate(resolve(out));
  writeFileSync(out, `${JSON.stringify({ kind: 'memory-eval-recorded', summary, facts, negatives }, null, 1)}\n`);
  console.log(JSON.stringify(summary, null, 2));
}

async function scoreAnswersCmd(runDir: string) {
  const set = readJson(join(DIR, 'set.json')) as EvalSet;
  const parse = await loadParser();
  const rows = new Map<string, MemoryRow[]>();
  for (const window of set.windows) {
    const path = join(runDir, `${window.item}.response.txt`);
    if (existsSync(path)) rows.set(window.item, parse(readFileSync(path, 'utf-8')));
  }
  const scored = scoreAnswers(set, rows);
  const out = argValue('--out');
  if (out) {
    assertPrivate(resolve(out));
    writeFileSync(out, `${JSON.stringify({ kind: 'memory-eval-answers', run: runDir, ...scored }, null, 1)}\n`);
  }
  console.log(JSON.stringify({ items: rows.size, complete: scored.complete, missing: scored.missing.length, facts: scored.facts, negatives: scored.negatives }, null, 2));
  if (!scored.complete) {
    console.error(`INCOMPLETE: ${scored.missing.length} item(s) without an answer; no verdict`);
    process.exitCode = 1;
  }
}

const command = process.argv[2];
assertPrivate(DIR);
if (command === 'pool') pool();
else if (command === 'pool-secrets') poolSecrets();
else if (command === 'label') await label();
else if (command === 'ingest') ingest();
else if (command === 'sample') sample();
else if (command === 'score-recorded') await scoreRecorded();
else if (command === 'score-answers' && process.argv[3]) await scoreAnswersCmd(resolve(process.argv[3]));
else {
  console.log(USAGE);
  process.exit(command ? 2 : 0);
}
