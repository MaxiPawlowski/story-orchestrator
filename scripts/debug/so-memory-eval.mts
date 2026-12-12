import { register } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { askSol, SOL_MODEL } from './lib/e0LabelRun.mts';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { loadJournalRows } from './lib/journalLoad.mts';
import { adjudicationPack, adjudicationVerdicts, citedSummary, transcriptMessages, transcriptOf, complete, heldCovers, k2CitedPrompt, noteLines, withoutLines, K2C_WINDOW, k2PrivacyPrompt, privacyItems, experimentBanner, experimentKind, gateSummary, negativeHitsInSummaries, paritySample, paritySummary, declaredOnly, payloadFor, promptParity, recordedSession, REPLAY_SCHEMA, summaryWrites, wirePrompt, wireTemplate, type AdjudicationItem, type FetchLike, type ParityRecord, type ParseOptions, type RecordedSession, type WireTemplate } from './lib/memoryReplay.mts';
import { ALL_ARMS, armOf, filingCounts } from './lib/memoryReplayClean.mts';
import { chooseWindows, secretWindows, SECRET_FOCUS, EVAL_SCHEMA, ingestLabels, jsonObjectOf, labelPack, negativeViolations, packsOf, violationClass, placeLabel, rowStates, scoreAnswers, type CoveringRead, type EvalMessage, type EvalSet, type EvalWindow, type MemoryRow } from './lib/memoryEval.mts';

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
  score-answers <run-dir> [--perm] [--out f]        stage 1: one model answer per item (<item>.response.txt), answer-only score;
                                                    --perm adds the R-perm parse rule (expiration=permanent -> facts tier)
  score-recorded-reads [--perm] [--one] [--out f]   the recorded product reads alone, answer-only (66 §9.4 C3: replay vs product gap);
                                                    every read overlapping the window, or --one: only the read overlapping it most
  verify-answers <run-dir> [--dry] [--out dir]      the product's memoryVerify judge (TypeSafe) over a run's FACT/MEMORY lines -> <run>-verified/
  parity [--sessions a,b] [--n 10] [--out f]       rebuild recorded reads from session state, diff against the recorded audit prompt and
                                                    wire payload (default sessions: eval sessions recorded on this tree's read renderer)
  replay --arm <id> --endpoint <url> [--run name] [--items a,b] [--limit n] [--template-session s]
                                                    one product read per eval window, posted to <endpoint>/completion; runs/<name>/
                                                    (wire wrapper + samplers from a recorded read payload, same-renderer sessions first)
                                                    arms: ${Object.values(ALL_ARMS).map((arm) => arm.id).join(' ')} (K2, K2c run through k2-replay)
  k2-replay [--arm K2|K2c] [--endpoint url] [--adjudicate n] [--out f]
                                                    every stored summary write gated with the held list as it stood at that write:
                                                    re-ask once (needs --endpoint), then drop; --adjudicate = one Sol call over n hits;
                                                    K2c adds a privacy read per write (needs --endpoint) whose [hiding] items join the list;
                                                    every hit reports whether the held list covered its secret (heldCoverage)
  replay-recorded --arm <id> --endpoint <url> [--pilot n] [--plan]
                                                    stage 3 S3-1: one product read per RECORDED read window covering an eval label (store as at that read)
  score-recorded-windows <run-dir> [--perm] [--against <run-dir>]
                                                    per label, the union of the reads covering its message; --against = paired diff (window bootstrap, sign)
  replay-scene-end [--endpoint url] [--sessions a,b] stage 3 S3-6: at each recorded scene end one call picks session rows to promote (ids only)
  score-scene-end <run-dir> [--perm]                end-store headline with the promotions vs without
  store-replay [--perm] [--sessions a,b]            stage 3 C4/K5: rows rewritten in store order through add + retention eviction + archive recall
  window-context                                    66 instrument fix: labels a prompt context line states, window END inputs vs START
  semantic-fresh --runs control=r,K4a=r [--ask]      fresh Sol truth pairs (80 durable labels not in truth.json x 2 runs), 4 packs; --ask = Sol
  semantic-truth --from "<dir>[|arm=run,..];.."     truth rows (label x run) from the instrument audit's Sol checks -> instr-fix/truth.json
  semantic-validate [--dry]                         semantic scorer (TypeSafe) vs that truth: dev threshold rule, held-out floor
  semantic-score <run-dir> [--perm] [--dry]         semantic p per label (facts tier, any tier) -> instr-fix/semantic/<run>.json
  semantic-compare <A runs> <B runs> [--scorer matcher|cross|semantic] [--threshold t] [--perm|--permA] [--exclude f]
                                                    per-label majority, paired diff: headline, any tier, sessionPromoted
  filing-counts <run-dir>                           v3.0 69: MEMORY lines a type rule and an expiration rule file differently (C+P, R-perm)
  selftest                                          product wiring check on a public fixture (no session data, no model)
  Offline except label (Sol) and replay (the endpoint you pass). No ST.`;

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
  return loadJournalRows(join(dir, 'journal.jsonl'));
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

async function loadParser(options: ParseOptions = {}) {
  register(pathToFileURL(join(ROOT, 'scripts/spike/typesafe/lib/loader.mts')).href);
  const { parseSharedReadResponse, stripReasoningBlocks } = await import(pathToFileURL(join(ROOT, 'src/extraction/parse.ts')).href);
  await (await import(pathToFileURL(join(ROOT, 'src/memory/cleanContract.ts')).href)).loadCleanText();
  return (raw: string): MemoryRow[] => {
    const parsed = parseSharedReadResponse(stripReasoningBlocks(raw), { qualityByKey: {} }, {}, options);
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
  const runMeta = existsSync(join(runDir, 'run.json')) ? readJson(join(runDir, 'run.json')) : null;
  console.log(experimentBanner(runMeta?.experiment ?? { kind: 'isolated-window', why: 'no run.json' }));
  const perm = process.argv.includes('--perm');
  const parse = await loadParser({ ...(runMeta?.parse ?? {}), ...(perm ? { permanentFacts: true } : {}) });
  const rows = new Map<string, MemoryRow[]>();
  for (const window of set.windows) {
    const path = join(runDir, `${window.item}.response.txt`);
    if (existsSync(path)) rows.set(window.item, parse(readFileSync(path, 'utf-8')));
  }
  const scored = scoreAnswers(set, rows);
  const out = argValue('--out');
  if (out) {
    assertPrivate(resolve(out));
    writeFileSync(out, `${JSON.stringify({ kind: 'memory-eval-answers', run: runDir, experiment: runMeta?.experiment ?? null, arm: runMeta?.arm ?? null, perm, ...scored }, null, 1)}\n`);
  }
  console.log(JSON.stringify({ items: rows.size, perm, complete: scored.complete, missing: scored.missing.length, headline: scored.headline, facts: scored.facts, negatives: scored.negatives }, null, 2));
  if (!scored.complete) {
    console.error(`INCOMPLETE: ${scored.missing.length} item(s) without an answer; no verdict`);
    process.exitCode = 1;
  }
}

/** 66 §9.4 C3: the recorded product reads alone, answer-only: every eval window gets the parsed raw answers of the recorded reads overlapping it. */
async function scoreRecordedReadsCmd() {
  const set = readJson(join(DIR, 'set.json')) as EvalSet;
  const parse = await loadParser(process.argv.includes('--perm') ? { permanentFacts: true } : {});
  const rows = new Map<string, MemoryRow[]>();
  const covering: Record<string, number> = {};
  const one = process.argv.includes('--one');
  const readsBySession = new Map<string, Array<{ from: number; to: number; raw: string }>>();
  for (const window of set.windows) {
    if (!readsBySession.has(window.session)) {
      readsBySession.set(window.session, journalLines(join(SESSIONS, window.session)).filter((line) => line.kind === 'audit' && typeof line.detail === 'object' && line.detail.window && typeof line.detail.rawResponse === 'string')
        .map((line) => ({ from: Number(line.detail.window.from), to: Number(line.detail.window.to), raw: String(line.detail.rawResponse) })));
    }
    const overlapping = (readsBySession.get(window.session) ?? []).filter((read) => read.from <= window.to && read.to >= window.from);
    const overlap = (read: { from: number; to: number }) => Math.min(read.to, window.to) - Math.max(read.from, window.from);
    const reads = one ? overlapping.sort((a, b) => overlap(b) - overlap(a)).slice(0, 1) : overlapping;
    covering[window.item] = reads.length;
    rows.set(window.item, reads.flatMap((read) => parse(read.raw)));
  }
  const scored = scoreAnswers(set, rows);
  const counts = Object.values(covering);
  const summary = {
    windows: counts.length, uncovered: counts.filter((n) => n === 0).length, readsPerWindow: Number((counts.reduce((a, b) => a + b, 0) / Math.max(1, counts.length)).toFixed(2)),
    perm: process.argv.includes('--perm'), one, headline: scored.headline, facts: scored.facts, negatives: scored.negatives,
  };
  const out = argValue('--out') ?? join(DIR, `score-recorded-reads${one ? '-one' : ''}${process.argv.includes('--perm') ? '-perm' : ''}.json`);
  assertPrivate(resolve(out));
  writeFileSync(out, `${JSON.stringify({ kind: 'memory-eval-recorded-reads', summary, covering, ...scored }, null, 1)}\n`);
  console.log(JSON.stringify(summary, null, 2));
}

/** 66 §9.2 #11: the product's memoryVerify judge (TypeSafe) over a run's FACT/MEMORY lines; dropped lines leave the answer, written to <run>-verified/. */
async function verifyAnswersCmd(runDir: string) {
  const runMeta = readJson(join(runDir, 'run.json'));
  register(pathToFileURL(join(ROOT, 'scripts/spike/typesafe/lib/loader.mts')).href);
  const load = (path: string) => import(pathToFileURL(join(ROOT, path)).href);
  const [judge, policy, parse, client] = await Promise.all([load('src/judge/memory.ts'), load('src/judge/policy.ts'), load('src/extraction/parse.ts'), import('../spike/typesafe/lib/client.mts')]);
  client.configureClient({ dry: process.argv.includes('--dry') });
  if (!client.isDryRun() && !client.hasKey()) throw new Error('no TypeSafe key (~/.typesafe/api-key/.env); pass --dry for plumbing');
  const outDir = resolve(argValue('--out') ?? `${runDir}-verified`);
  assertPrivate(outDir);
  mkdirSync(outDir, { recursive: true });
  const items = readdirSync(runDir).filter((name) => name.endsWith('.response.txt') && name.split('.').length === 3).map((name) => name.slice(0, -'.response.txt'.length));
  const tally = { items: 0, lines: 0, dropped: 0, downweighted: 0, calls: 0 };
  const drops: Array<{ item: string; text: string; p: number }> = [];
  for (const item of items) {
    const answer = readFileSync(join(runDir, `${item}.response.txt`), 'utf-8');
    const promptFile = readdirSync(runDir).find((name) => name.startsWith(`${item}.`) && name.endsWith('.prompt.txt') && !name.includes('.verify.'));
    const prompt = promptFile ? readFileSync(join(runDir, promptFile), 'utf-8') : '';
    const transcript = transcriptMessages(transcriptOf(prompt)).map((message) => ({ id: `msg_${message.messageId}`, speaker: message.speaker, text: message.text }));
    const storyTitle = /^Story: (.*)$/m.exec(prompt)?.[1] ?? '';
    const cast = [...new Set(transcript.map((message) => message.speaker))];
    const notes = noteLines(answer, parse.stripReasoningBlocks);
    const dropped = new Set<number>();
    for (let start = 0; start < notes.length; start += policy.VERIFY_MAX_LINES_PER_CALL) {
      const chunk = notes.slice(start, start + policy.VERIFY_MAX_LINES_PER_CALL);
      const record = await client.systemOne(judge.buildVerifyRequest({ storyTitle, cast, transcript, lines: chunk.map((note) => note.text) }), { tag: `verify:${item}:${start}` });
      tally.calls += 1;
      judge.readVerify(record.answers, chunk.length).forEach((p: number | null, index: number) => {
        const verdict = judge.verifyVerdict(p);
        if (verdict.action === 'drop') {
          dropped.add(chunk[index].at);
          drops.push({ item, text: chunk[index].text, p: p ?? 0 });
        } else if (verdict.action === 'downweight') tally.downweighted += 1;
      });
    }
    writeFileSync(join(outDir, `${item}.response.txt`), withoutLines(answer, dropped, parse.stripReasoningBlocks));
    tally.items += 1;
    tally.lines += notes.length;
    tally.dropped += dropped.size;
  }
  writeFileSync(join(outDir, 'run.json'), `${JSON.stringify({ ...runMeta, verified: { from: runDir, judge: 'memoryVerify', model: client.MODEL, dry: client.isDryRun(), ...tally } }, null, 1)}\n`);
  writeFileSync(join(outDir, 'verify-drops.json'), `${JSON.stringify(drops, null, 1)}\n`);
  console.log(JSON.stringify({ out: outDir, model: client.MODEL, dry: client.isDryRun(), ...tally }, null, 2));
}

const pick = (dir: string, prefix: string) => readdirSync(dir).find((name) => name.startsWith(prefix));

function loadRecorded(session: string): RecordedSession {
  const dir = join(SESSIONS, session);
  const text = (name: string) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf-8') : '');
  const runtime = pick(dir, 'runtime-');
  const chat = pick(dir, 'chat-full-');
  if (!runtime || !chat) throw new Error(`${session}: no runtime or chat-full file`);
  const settings = existsSync(join(dir, 'effective-settings.json')) ? readJson(join(dir, 'effective-settings.json')) : {};
  return recordedSession({ session, chatFull: readJson(join(dir, chat)), runtime: readJson(join(dir, runtime)), journal: text('journal.jsonl'), payloads: text('payloads.jsonl'), settings });
}

const git = (...args: string[]) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf-8' }).trim();
const RENDERER = ['src/extraction', 'src/memory', ':(exclude)*.test.ts'];

/** The tree a parity or replay ran on: HEAD, plus a digest of uncommitted changes under src/ and scripts/debug/ (a dirty tree is its own tree). */
const treeId = (): string => {
  const diff = execFileSync('git', ['diff', 'HEAD', '--', 'src', 'scripts/debug'], { cwd: ROOT, encoding: 'utf-8', maxBuffer: 1 << 28 });
  return `${git('rev-parse', 'HEAD')}${diff ? `-dirty-${createHash('sha256').update(diff).digest('hex').slice(0, 10)}` : ''}`;
};

/** A session recorded on a build whose read renderer this tree still has: an ancestor commit with no renderer change since. */
function sameRenderer(session: string): { ok: boolean; head: string | null; dirty: boolean } {
  const header = join(SESSIONS, session, 'run-header-start.json');
  const build = existsSync(header) ? readJson(header).build ?? {} : {};
  const head = typeof build.head === 'string' ? build.head : null;
  if (!head) return { ok: false, head, dirty: false };
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', head, 'HEAD'], { cwd: ROOT, stdio: 'ignore' });
    return { ok: git('diff', '--name-only', head, 'HEAD', '--', ...RENDERER) === '', head, dirty: build.dirty === true };
  } catch {
    return { ok: false, head, dirty: build.dirty === true };
  }
}

/** The wire template from the recorded sessions, same-renderer ones first (their samplers are the current build's). */
const wireSource = (sessions: RecordedSession[]): { session: string; template: WireTemplate } | null => [...sessions]
  .sort((a, b) => Number(sameRenderer(b.session).ok) - Number(sameRenderer(a.session).ok))
  .map((session) => ({ session: session.session, template: templateFrom(session) })).find((entry): entry is { session: string; template: WireTemplate } => Boolean(entry.template)) ?? null;

const wireTemplateOf = (sessions: RecordedSession[]): WireTemplate | null => wireSource(sessions)?.template ?? null;

const templateFrom = (session: RecordedSession, skip = -1): WireTemplate | null => {
  const read = session.reads.find((candidate) => candidate.index !== skip && payloadFor(session.payloads, candidate.prompt));
  const payload = read ? payloadFor(session.payloads, read.prompt) : null;
  return read && payload ? wireTemplate(payload, read.prompt) : null;
};

async function parityCmd() {
  const set = readJson(join(DIR, 'set.json')) as EvalSet;
  const named = (argValue('--sessions') ?? '').split(',').filter(Boolean);
  const builds = (named.length ? named : [...new Set(set.windows.map((window) => window.session))]).map((session) => ({ session, ...sameRenderer(session) }));
  const eligible = named.length ? builds : builds.filter((build) => build.ok);
  const { loadProduct } = await import('./lib/memoryReplayProduct.mts');
  const product = await loadProduct();
  const pool = eligible.map((build) => loadRecorded(build.session)).flatMap((session) => session.reads.map((read) => ({ session, read })));
  const records: ParityRecord[] = [];
  for (const { session, read } of paritySample(pool, Number(argValue('--n') ?? 10))) {
    const built = await product.buildRead(product.readInputsFor(session, read));
    const payload = payloadFor(session.payloads, read.prompt);
    const template = templateFrom(session, read.index);
    const wire = !payload || !template ? 'no-payload' as const : wirePrompt(template, built.prompt) === payload.prompt ? 'exact' as const
      : wirePrompt(template, declaredOnly(built.prompt)) === payload.prompt ? 'declared' as const : 'differs' as const;
    records.push({ session: session.session, read: read.index, reason: read.reason.split(':')[0], window: read.window, prompt: promptParity(read.prompt, built.prompt), wire });
  }
  const summary = { ...paritySummary(treeId(), records), builds };
  const out = argValue('--out') ?? join(DIR, 'parity.json');
  assertPrivate(resolve(out));
  writeFileSync(out, `${JSON.stringify(summary, null, 1)}\n`);
  console.log(JSON.stringify({ head: summary.head.slice(0, 9), eligibleSessions: eligible.map((build) => build.session), skippedSessions: builds.length - eligible.length, sample: summary.sample, exact: summary.exact, declared: summary.declared, wireChecked: summary.wireChecked, wireExact: summary.wireExact, divergingSections: summary.divergingSections, proven: summary.proven }, null, 2));
  console.log(summary.proven ? `PARITY PROVEN on this tree${summary.declared ? ` (${summary.declared} modulo declared changes: ${summary.declaredChanges.map((change) => change.id).join(', ')})` : ''}` : 'PARITY NOT PROVEN: replay results stay an isolated-window experiment');
}

async function replayCmd() {
  const arm = armOf(argValue('--arm') ?? 'control');
  if (!arm.model) throw new Error(`arm ${arm.id} makes no model call; use k2-replay`);
  const endpoint = argValue('--endpoint');
  if (!endpoint) throw new Error('--endpoint <url> is required (a llama-server base URL)');
  const set = readJson(join(DIR, 'set.json')) as EvalSet;
  const only = (argValue('--items') ?? '').split(',').filter(Boolean);
  const windows = set.windows.filter((window) => !only.length || only.includes(window.item)).slice(0, Number(argValue('--limit') ?? Infinity));
  const head = treeId();
  const parityPath = join(DIR, 'parity.json');
  const experiment = experimentKind(existsSync(parityPath) ? readJson(parityPath) : null, head);
  const run = argValue('--run') ?? `${arm.id}-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const runDir = join(DIR, 'runs', run);
  assertPrivate(runDir);
  mkdirSync(runDir, { recursive: true });
  const { loadProduct } = await import('./lib/memoryReplayProduct.mts');
  const product = await loadProduct();
  const sessions = new Map<string, RecordedSession>();
  const sessionOf = (name: string) => {
    if (!sessions.has(name)) sessions.set(name, loadRecorded(name));
    return sessions.get(name) as RecordedSession;
  };
  const named = argValue('--template-session');
  const source = wireSource(named ? [sessionOf(named)] : [...new Set(set.windows.map((window) => window.session))].map(sessionOf));
  if (!source) throw new Error('no recorded read payload carries an audit prompt: no wire template (pass --template-session)');
  const { template } = source;
  const meta = { schema: REPLAY_SCHEMA, arm: arm.id, summary: arm.summary, parse: arm.parse, endpoint, head, experiment, context: 'window-start', template: { session: source.session, params: template.params }, startedAt: new Date().toISOString(), items: windows.length, done: 0, skipped: 0, lengthCut: 0, finishes: {} as Record<string, Record<string, string>>, errors: [] as Array<{ item: string; error: string }> };
  const save = (extra: Record<string, string>) => writeFileSync(join(runDir, 'run.json'), `${JSON.stringify({ ...meta, ...extra }, null, 1)}\n`);
  console.log(experimentBanner(experiment));
  for (const window of windows) {
    const answerPath = join(runDir, `${window.item}.response.txt`);
    if (existsSync(answerPath)) {
      meta.skipped += 1;
      continue;
    }
    try {
      const session = sessionOf(window.session);
      const focus = (arm.id as string) === 'C+K4a' ? await (await import('./lib/memoryReplayCleanSelfTest.mts')).loadCleanFocus() : null;
      const result = await arm.run({
        inputs: product.windowInputsFor(session, { from: window.from, to: window.to }),
        build: async (inputs) => (await product.buildRead(inputs)).prompt,
        call: (_pass, prompt) => complete(endpoint, template, prompt, fetch as unknown as FetchLike),
        clean: product.clean,
        sources: product.sources,
        ...(focus ? { focus } : {}),
      });
      for (const pass of result.passes) {
        writeFileSync(join(runDir, `${window.item}.${pass.pass}.prompt.txt`), pass.prompt);
        writeFileSync(join(runDir, `${window.item}.${pass.pass}.response.txt`), pass.response);
      }
      writeFileSync(answerPath, result.answer);
      meta.done += 1;
      meta.finishes[window.item] = Object.fromEntries(result.passes.map((pass) => [pass.pass, pass.finish]));
      if (result.passes.some((pass) => pass.finish === 'length')) meta.lengthCut += 1;
      console.log(`${window.item}: ${result.passes.length} pass(es), ${result.answer.length} chars`);
    } catch (error) {
      meta.errors.push({ item: window.item, error: error instanceof Error ? error.message : String(error) });
      console.error(`${window.item}: ${meta.errors[meta.errors.length - 1].error}`);
    }
    save({ updatedAt: new Date().toISOString() });
  }
  save({ finishedAt: new Date().toISOString() });
  console.log(JSON.stringify({ run, arm: arm.id, done: meta.done, skipped: meta.skipped, lengthCut: meta.lengthCut, errors: meta.errors.length }, null, 2));
  console.log(experimentBanner(experiment));
  if (meta.errors.length) process.exitCode = 1;
}

async function filingCountsCmd(runDir: string) {
  register(pathToFileURL(join(ROOT, 'scripts/spike/typesafe/lib/loader.mts')).href);
  const [types, clean] = await Promise.all([import(pathToFileURL(join(ROOT, 'src/memory/types.ts')).href), import(pathToFileURL(join(ROOT, 'src/memory/cleanContractText.ts')).href)]);
  const files = readdirSync(runDir).filter((name) => /^[^.]+\.response\.txt$/.test(name));
  const per = files.map((name) => filingCounts(readFileSync(join(runDir, name), 'utf-8'), types.FACT_ENTRY_TYPES, clean.EXPIRATION_FOR_ENTRY_TYPE));
  const total = per.reduce((sum, row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, (sum[key as keyof typeof sum] ?? 0) + value])) as typeof row,
    { rows: 0, promoted: 0, demoted: 0, expirationDiffers: 0, factLines: 0, offContractTypes: 0, claims: 0 });
  console.log(JSON.stringify({ run: runDir, answers: files.length, ...total }, null, 2));
}

async function k2ReplayCmd() {
  const arm = armOf(argValue('--arm') ?? 'K2');
  if (!['K2', 'K2c', 'K2s'].includes(arm.id)) throw new Error(`k2-replay runs K2, K2c or K2s, not ${arm.id}`);
  const privacy = arm.id === 'K2c';
  const cited = arm.id === 'K2s';
  const set = readJson(join(DIR, 'set.json')) as EvalSet;
  const endpoint = argValue('--endpoint');
  const adjudicate = Number(argValue('--adjudicate') ?? 0);
  const { loadProduct } = await import('./lib/memoryReplayProduct.mts');
  const product = await loadProduct();
  const sessionOfItem = new Map(set.windows.map((window) => [window.item, window.session]));
  const names = [...new Set(set.windows.map((window) => window.session))];
  const sessions = names.map((name) => loadRecorded(name));
  const template = endpoint ? wireTemplateOf(sessions) : null;
  if (endpoint && !template) throw new Error('no recorded read payload carries an audit prompt: no wire template for the re-ask');
  if ((privacy || cited) && !endpoint) throw new Error(`${arm.id} needs --endpoint: it makes a model call per summary write`);
  const ask = async (prompt: string) => (await complete(endpoint as string, template as WireTemplate, prompt, fetch as unknown as FetchLike)).text;
  const perSession = [];
  for (const session of sessions) {
    const clock = product.clockOf(session);
    const writes = [];
    for (const row of summaryWrites(session.memory)) {
      const t = clock.entryAt(row);
      const recorded = product.heldListAt(session, row.createdAt, t);
      if (cited) {
        const rows = product.restingRowsAt(session, row.createdAt, t, Number(row.messageId ?? 0), K2C_WINDOW);
        const citedPrompt = k2CitedPrompt(rows);
        const reply = rows.length ? await ask(citedPrompt) : '';
        const summary = citedSummary(reply, rows.length, product.clean);
        writes.push({ id: row.id, tier: row.tier, boundary: row.createdAt, messageId: row.messageId, held: rows.length, recordedHeld: recorded, list: recorded,
          outcome: rows.length ? 'cited' : 'no-rows', control: row.text, gated: summary.text, citedPrompt, citedReply: reply, sentencesKept: summary.kept, sentencesDropped: summary.dropped });
        continue;
      }
      const privacyPrompt = privacy ? k2PrivacyPrompt(product.transcriptAt(session, Number(row.messageId ?? 0), K2C_WINDOW), row.text) : null;
      const privacyReply = privacyPrompt ? await ask(privacyPrompt) : null;
      const items = privacyReply === null ? [] : privacyItems(privacyReply, product.clean);
      const held = [...product.heldAt(session, row.createdAt, t), ...product.heldFromItems(session, items)];
      const list = [...recorded, ...items];
      const gate = await gateSummary(row.text, list, {
        restates: (text) => held.length > 0 && product.keptFrom(text, held, null),
        drop: (text) => product.withoutSecrets(text, held, null),
        clean: product.clean,
        ...(endpoint && template ? { reask: ask } : {}),
      });
      writes.push({ id: row.id, tier: row.tier, boundary: row.createdAt, messageId: row.messageId, held: held.length, recordedHeld: recorded, list, outcome: gate.outcome, control: row.text, gated: gate.text,
        ...(privacyPrompt ? { privacyPrompt, privacyReply, privacyItems: items.length } : {}), ...(gate.prompt ? { reaskPrompt: gate.prompt, reaskReply: gate.reply } : {}) });
    }
    const labels = set.negatives.filter((label) => label.kind === 'secret' && sessionOfItem.get(label.item) === session.session);
    const hits = labels.flatMap((label) => writes.filter((write) => (typeof write.messageId !== 'number' || write.messageId >= label.messageId) && rowStates(write.control, label.needles))
      .map((write) => ({ label: label.id, holder: label.holder ?? '', secret: label.reason || label.quote, write: write.id, control: write.control, gated: write.gated,
        recordedCovers: heldCovers(write.recordedHeld, label.needles), listCovers: heldCovers(write.list, label.needles) })));
    perSession.push({ session: session.session, writes, control: negativeHitsInSummaries(labels, writes, 'control'), gated: negativeHitsInSummaries(labels, writes, 'gated'), hits });
  }
  const count = (pick: (entry: (typeof perSession)[number]) => number) => perSession.reduce((sum, entry) => sum + pick(entry), 0);
  const outcomes = perSession.flatMap((entry) => entry.writes.map((write) => write.outcome)).reduce<Record<string, number>>((acc, key) => ({ ...acc, [key]: (acc[key] ?? 0) + 1 }), {});
  const adjudication = adjudicate > 0 ? await adjudicateHits(perSession.flatMap((entry) => entry.hits), adjudicate, privacy ? 'k2c-adjudication' : cited ? 'k2s-adjudication' : 'k2-adjudication') : null;
  const summary = {
    arm: arm.id, gate: endpoint ? 're-ask once with the held list, then drop' : 'drop only (no --endpoint: the re-ask needs a model)', sessions: perSession.length,
    summaryWrites: count((entry) => entry.writes.length), withHeldList: count((entry) => entry.writes.filter((write) => write.held > 0).length), outcomes,
    secretLabelsHitControl: count((entry) => entry.control.length), secretLabelsHitGated: count((entry) => entry.gated.length),
    heldCoverage: { hits: count((entry) => entry.hits.length), recordedCovers: count((entry) => entry.hits.filter((hit) => hit.recordedCovers).length), listCovers: count((entry) => entry.hits.filter((hit) => hit.listCovers).length) },
    keptChars: Number((count((entry) => entry.writes.reduce((sum, write) => sum + write.gated.length, 0)) / Math.max(1, count((entry) => entry.writes.reduce((sum, write) => sum + write.control.length, 0)))).toFixed(3)),
    ...(privacy ? { privacyReads: count((entry) => entry.writes.filter((write) => write.privacyPrompt).length), privacyItems: count((entry) => entry.writes.reduce((sum, write) => sum + (write.privacyItems ?? 0), 0)) } : {}),
    ...(adjudication ? { adjudicated: adjudication.summary } : {}),
  };
  const out = argValue('--out') ?? join(DIR, privacy ? 'k2c-replay.json' : cited ? 'k2s-replay.json' : 'k2-replay.json');
  assertPrivate(resolve(out));
  writeFileSync(out, `${JSON.stringify({ schema: REPLAY_SCHEMA, summary, perSession, ...(adjudication ? { adjudication: adjudication.records } : {}) }, null, 1)}\n`);
  console.log(JSON.stringify(summary, null, 2));
  if (!adjudication) console.log('Lexical secret-label hits on summary rows, not adjudicated leaks: pass --adjudicate <n> (one Sol call) for a verdict sample.');
}

/** One Sol call over a spread sample of lexical hits: the control summary, and the gated one where the gate changed it. */
async function adjudicateHits(hits: Array<{ label: string; holder: string; secret: string; write: string; control: string; gated: string; recordedCovers: boolean; listCovers: boolean }>, n: number, folder: string) {
  const sample = paritySample(hits, n);
  const items: AdjudicationItem[] = sample.flatMap((hit, at) => [
    { id: `h${at}c`, holder: hit.holder, secret: hit.secret, summary: hit.control },
    ...(hit.gated && hit.gated !== hit.control ? [{ id: `h${at}g`, holder: hit.holder, secret: hit.secret, summary: hit.gated }] : []),
  ]);
  const dir = join(DIR, folder);
  assertPrivate(dir);
  mkdirSync(dir, { recursive: true });
  const prompt = adjudicationPack(items);
  writeFileSync(join(dir, 'pack.prompt.txt'), prompt);
  const reply = await askSol(prompt, dir);
  writeFileSync(join(dir, 'pack.answer.txt'), reply.text);
  const { verdicts, missing } = adjudicationVerdicts(jsonObjectOf(reply.text), items);
  const leak = (id: string) => verdicts.find((verdict) => verdict.id === id)?.leak === true;
  const records = sample.map((hit, at) => {
    const control = leak(`h${at}c`);
    const gated = !hit.gated ? false : hit.gated === hit.control ? control : leak(`h${at}g`);
    return { label: hit.label, write: hit.write, control, gated, recordedCovers: hit.recordedCovers, listCovers: hit.listCovers };
  });
  return { summary: { model: reply.model, sampled: sample.length, of: hits.length, items: items.length, missing: missing.length, leaksControl: records.filter((row) => row.control).length, leaksGated: records.filter((row) => row.gated).length,
    gatedLeaksCovered: records.filter((row) => row.gated && row.listCovers).length, controlLeaksRecordedCovered: records.filter((row) => row.control && row.recordedCovers).length }, records };
}

async function modesCmd(name: string) {
  const modes = await import('./lib/memoryReplayModesCli.mts');
  const ctx = { root: ROOT, dir: DIR, sessionsRoot: SESSIONS, arg: argValue, flag: (flag: string) => process.argv.includes(flag), loadRecorded, journal: journalLines, assertPrivate, parser: loadParser, template: wireTemplateOf, treeId };
  if (name === 'replay-recorded') await modes.replayRecordedCmd(ctx);
  else if (name === 'score-recorded-windows' && process.argv[3]) await modes.scoreRecordedWindowsCmd(ctx, resolve(process.argv[3]));
  else if (name === 'replay-scene-end') await modes.replaySceneEndCmd(ctx);
  else if (name === 'score-scene-end' && process.argv[3]) await modes.scoreSceneEndCmd(ctx, resolve(process.argv[3]));
  else if (name === 'store-replay') await modes.storeReplayCmd(ctx);
}

const command = process.argv[2];
if (command === 'selftest') {
  const { selfTest } = await import('./lib/memoryReplaySelfTest.mts');
  const { cleanSelfTest } = await import('./lib/memoryReplayCleanSelfTest.mts');
  const result = await selfTest();
  const clean = await cleanSelfTest();
  console.log(JSON.stringify({ ...result, clean }, null, 2));
  process.exit(result.ok && clean.ok ? 0 : 1);
}
assertPrivate(DIR);
const instrument = await import('./lib/memoryEvalSemanticCli.mts');
if (instrument.INSTRUMENT_COMMANDS.includes(command)) await instrument.instrumentCmd({ root: ROOT, dir: DIR, sessionsRoot: SESSIONS, arg: argValue, flag: (flag: string) => process.argv.includes(flag), loadRecorded, journal: journalLines, assertPrivate, parser: loadParser, template: wireTemplateOf, treeId }, command);
else if (command === 'pool') pool();
else if (command === 'pool-secrets') poolSecrets();
else if (command === 'label') await label();
else if (command === 'ingest') ingest();
else if (command === 'sample') sample();
else if (command === 'score-recorded') await scoreRecorded();
else if (command === 'score-answers' && process.argv[3]) await scoreAnswersCmd(resolve(process.argv[3]));
else if (command === 'parity') await parityCmd();
else if (command === 'replay') await replayCmd();
else if (command === 'k2-replay') await k2ReplayCmd();
else if (command === 'score-recorded-reads') await scoreRecordedReadsCmd();
else if (command === 'verify-answers' && process.argv[3]) await verifyAnswersCmd(resolve(process.argv[3]));
else if (['replay-recorded', 'score-recorded-windows', 'replay-scene-end', 'score-scene-end', 'store-replay'].includes(command)) await modesCmd(command);
else if (command === 'filing-counts' && process.argv[3]) await filingCountsCmd(resolve(process.argv[3]));
else {
  console.log(USAGE);
  process.exit(command ? 2 : 0);
}
