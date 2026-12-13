#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { harnessFs } from '../../lib/laneSafety.mjs';

const HELP = `judge-dataset.mjs: collect logged judge calls and TypeSafe answers (plan v3.0 92 A/B/C). Read only.

  node scripts/spike/typesafe/judge-dataset.mjs --out test/sessions/evidence/plan92/judge-dataset [--st-root <dir>]
       [--sessions <so-sessions work tree>] [--lanes-root <dir>]... [--no-backups] [--max-mb 64]

Sources: ST chat metadata rings (extras.judge.calls) in the ST data at .st-root and in every lane copy
(C:/dev/so-*lanes*/<n>/data), chat backups, JSON/JSONL evidence under test/sessions and lane debug dirs, the spike
cache (<lanes>/<n>/debug/typesafe-spike/cache), matrix calls.jsonl (test/measurements, lane debug) and the judge goldens.
Writes rings.jsonl, requests.jsonl, summary.json to --out, which must sit under --sessions (default test/sessions,
the private so-sessions work tree; from a worktree pass the main checkout's).
Nothing outside --out is written.`;

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) { console.log(HELP); process.exit(0); }
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const many = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));

const outArg = opt('--out');
if (!outArg) { console.error('--out is required'); process.exit(2); }
const OUT = resolve(outArg);
const SESSIONS = resolve(opt('--sessions') ?? join(REPO, 'test', 'sessions'));
const PRIVATE = SESSIONS + sep;
if (!(OUT + sep).startsWith(PRIVATE)) { console.error(`--out must be under ${PRIVATE} (private so-sessions tree)`); process.exit(2); }
const MAX_BYTES = Number(opt('--max-mb') ?? 64) * 1024 * 1024;
const withBackups = !args.includes('--no-backups');

const readStRoot = () => {
  const given = opt('--st-root') ?? process.env.ST_ROOT;
  if (given) return resolve(given);
  const file = join(REPO, '.st-root');
  return existsSync(file) ? resolve(readFileSync(file, 'utf-8').trim()) : null;
};
const ST_ROOT = readStRoot();
const lanesRoots = () => {
  const given = many('--lanes-root');
  if (given.length) return given.map((p) => resolve(p));
  const base = 'C:/dev';
  return existsSync(base) ? readdirSync(base).filter((n) => /^so-.*lanes/.test(n)).map((n) => join(base, n)).filter((p) => isDir(p)) : [];
};

function isDir(p) { try { return statSync(p).isDirectory(); } catch { return false; } }
function isFile(p) { try { return statSync(p).isFile(); } catch { return false; } }
const sha = (text) => createHash('sha256').update(text).digest('hex');
const stable = (value) => JSON.stringify(value, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));

function* walk(dir, { depth = 12, skip = () => false } = {}) {
  if (depth < 0 || !isDir(dir)) return;
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (skip(full, entry)) continue;
    if (entry.isDirectory()) yield* walk(full, { depth: depth - 1, skip });
    else if (entry.isFile()) yield full;
  }
}

async function firstLine(file) {
  const stream = createReadStream(file, { encoding: 'utf-8' });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of lines) { lines.close(); stream.destroy(); return line; }
  return null;
}

async function* jsonLines(file) {
  const stream = createReadStream(file, { encoding: 'utf-8' });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    try { yield JSON.parse(line); } catch { stats.unparsable += 1; }
  }
}

const stats = { filesScanned: 0, filesWithCalls: 0, unparsable: 0, skippedLarge: 0, bySourceKind: {} };
const rings = new Map();
const requests = new Map();

const isRingRow = (row) => row && typeof row === 'object' && typeof row.use === 'string' && typeof row.at === 'string'
  && ('latencyMs' in row) && ('questionCount' in row || 'stateChars' in row);

function* ringRows(node, path = []) {
  if (Array.isArray(node)) {
    if (node.length && node.every(isRingRow)) { yield { rows: node, path }; return; }
    for (const item of node) if (item && typeof item === 'object') yield* ringRows(item, path);
    return;
  }
  if (!node || typeof node !== 'object') return;
  for (const [key, value] of Object.entries(node)) if (value && typeof value === 'object') yield* ringRows(value, [...path, key]);
}

const storyOf = (path) => { const i = path.indexOf('stories'); return i >= 0 ? path[i + 1] ?? null : null; };

const answeredRing = (row) => Boolean(!row.fallback && !row.discarded && !row.cached && (row.provider ?? 'typesafe') === 'typesafe'
  && typeof row.model === 'string' && /^jev/.test(row.model));
const usableRing = (row) => answeredRing(row) && Boolean(row.p && Object.keys(row.p).length > 0);

function addRings(doc, kind, file) {
  let found = 0;
  for (const { rows, path } of ringRows(doc)) {
    for (const row of rows) {
      const key = sha(stable([row.use, row.at, row.boundary, row.messageId, row.latencyMs, row.stateChars, row.questionCount, row.fallback ?? null, row.p ?? null]));
      const seen = rings.get(key);
      const where = { kind, file, story: storyOf(path) };
      if (seen) { seen.sources.push(where); continue; }
      rings.set(key, { key, ...row, answered: answeredRing(row), usable: usableRing(row), sources: [where] });
      found += 1;
    }
  }
  return found;
}

const signature = (questions) => Object.keys(questions ?? {}).sort().join(',');
function addRequest({ use, state, questions, answers, model, at, latencyMs, kind, file }) {
  if (state === undefined || !questions) return false;
  const inputHash = sha(stable([state, questions]));
  const key = sha(`${inputHash}|${model ?? ''}`);
  const seen = requests.get(key);
  const where = { kind, file };
  if (seen) { seen.sources.push(where); if (!seen.use && use) seen.use = use; return false; }
  const usable = Boolean(answers && Object.keys(answers).length) && typeof model === 'string' && /^jev/.test(model);
  requests.set(key, { key, inputHash, use: use ?? null, signature: signature(questions), model: model ?? null, at: at ?? null, latencyMs: latencyMs ?? null,
    usable, state, questions, answers: answers ?? null, sources: [where] });
  return true;
}

function bump(kind, files = 0, calls = 0) {
  const row = stats.bySourceKind[kind] ?? (stats.bySourceKind[kind] = { files: 0, filesWithCalls: 0, newRows: 0 });
  row.files += files;
  if (calls) { row.filesWithCalls += 1; row.newRows += calls; stats.filesWithCalls += 1; }
}

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf-8')); } catch { stats.unparsable += 1; return null; } };
const sizeOk = (file) => { try { if (statSync(file).size <= MAX_BYTES) return true; } catch { return false; } stats.skippedLarge += 1; return false; };

async function scanChatFile(file, kind) {
  stats.filesScanned += 1;
  const line = await firstLine(file).catch(() => null);
  if (!line || !line.includes('"questionCount"')) { bump(kind, 1); return; }
  let doc;
  try { doc = JSON.parse(line); } catch { stats.unparsable += 1; bump(kind, 1); return; }
  bump(kind, 1, addRings(doc, kind, file));
}

async function scanEvidenceFile(file, kind) {
  if (!sizeOk(file)) return;
  stats.filesScanned += 1;
  if (file.endsWith('.jsonl')) {
    if (/calls\.jsonl$/.test(file)) {
      let added = 0;
      for await (const row of jsonLines(file)) {
        if (row?.request && (row.arm ?? 'typesafe') === 'typesafe') {
          if (addRequest({ use: row.use, state: row.request.state, questions: row.request.questions, answers: row.answers, model: row.model, latencyMs: row.latencyMs, kind: `${kind}:matrix`, file })) added += 1;
        } else if (row) added += addRings(row, kind, file);
      }
      bump(kind, 1, added);
      return;
    }
    const line = await firstLine(file).catch(() => null);
    if (!line || !line.includes('"questionCount"')) { bump(kind, 1); return; }
    try { bump(kind, 1, addRings(JSON.parse(line), kind, file)); } catch { stats.unparsable += 1; bump(kind, 1); }
    return;
  }
  const text = (() => { try { return readFileSync(file, 'utf-8'); } catch { return ''; } })();
  if (!text.includes('"questionCount"')) { bump(kind, 1); return; }
  let doc;
  try { doc = JSON.parse(text); } catch { stats.unparsable += 1; bump(kind, 1); return; }
  bump(kind, 1, addRings(doc, kind, file));
}

function scanSpikeCache(dir, kind) {
  for (const file of walk(dir, { depth: 1 })) {
    if (!file.endsWith('.json')) continue;
    stats.filesScanned += 1;
    const doc = readJson(file);
    const body = doc?.body;
    const response = doc?.response;
    const added = body && response && !doc.dry ? addRequest({ use: null, state: body.state, questions: body.questions, answers: response.answers, model: response.model ?? body.model,
      at: doc.at ?? null, latencyMs: doc.latencyMs ?? null, kind, file }) : false;
    bump(kind, 1, added ? 1 : 0);
  }
}

const goldenUse = (name) => name.replace(/\.(run\d|calibration)\.json$/, '').replace(/\.json$/, '');
const goldenHashes = new Map();
function scanGoldens(dir) {
  const kind = 'golden';
  for (const file of walk(dir, { depth: 0 })) {
    if (!file.endsWith('.json')) continue;
    stats.filesScanned += 1;
    const doc = readJson(file);
    if (!doc) continue;
    const use = goldenUse(basename(file));
    let added = 0;
    for (const call of Array.isArray(doc.calls) ? doc.calls : []) {
      if (call?.state === undefined || !call.questions) continue;
      goldenHashes.set(sha(stable([call.state, call.questions])), use);
      if (addRequest({ use, state: call.state, questions: call.questions, answers: call.answers, model: call.model ?? doc.model, at: doc.recordedAt, latencyMs: call.latencyMs, kind, file })) added += 1;
    }
    if (Array.isArray(doc.rows) && doc.rows.some((row) => row?.answers)) {
      const rowsKind = 'golden:fixture-rows';
      const row = stats.bySourceKind[rowsKind] ?? (stats.bySourceKind[rowsKind] = { files: 0, filesWithCalls: 0, newRows: 0, byUse: {} });
      row.files += 1;
      const answered = doc.rows.filter((r) => r?.answers && /^jev/.test(r.model ?? doc.model ?? '')).length;
      row.byUse[use] = (row.byUse[use] ?? 0) + answered;
      row.newRows += answered;
    }
    bump(kind, 1, added);
  }
}

function insideAny(target, roots) {
  let real;
  try { real = realpathSync(target); } catch { return false; }
  return roots.some((root) => (real + sep).startsWith(root + sep));
}

async function main() {
  await harnessFs.mkdir(OUT, { recursive: true });
  const ownerData = ST_ROOT ? join(ST_ROOT, 'data', 'default-user') : null;
  const userDirs = [];
  if (ownerData && isDir(ownerData)) userDirs.push({ dir: ownerData, kind: 'owner-st' });
  const roots = lanesRoots();
  for (const root of roots) {
    for (const lane of readdirSync(root)) {
      const laneDir = join(root, lane);
      if (!isDir(laneDir)) continue;
      const data = join(laneDir, 'data', 'default-user');
      if (isDir(data) && !(ownerData && insideAny(data, [realpathSync(ownerData)]))) userDirs.push({ dir: data, kind: 'lane' });
      for (const sub of ['debug']) {
        const dbg = join(laneDir, sub);
        const cache = join(dbg, 'typesafe-spike', 'cache');
        if (isDir(cache)) scanSpikeCache(cache, 'spike-cache');
        for (const file of walk(dbg, { depth: 8, skip: (full) => full.includes(`${sep}typesafe-spike${sep}`) || /\b(shots|bundle|screens?)\b/.test(basename(full)) })) {
          if (/\.(json|jsonl)$/.test(file)) await scanEvidenceFile(file, 'lane-debug');
        }
      }
    }
  }
  for (const { dir, kind } of userDirs) {
    for (const sub of ['chats', 'group chats', ...(withBackups ? ['backups'] : [])]) {
      for (const file of walk(join(dir, sub), { depth: 3 })) if (file.endsWith('.jsonl')) await scanChatFile(file, sub === 'backups' ? `${kind}:backup` : kind);
    }
  }
  const sessions = SESSIONS;
  for (const file of walk(sessions, { depth: 10, skip: (full) => (full + sep).startsWith(OUT + sep) || full.includes(`${sep}.git${sep}`) || basename(full) === 'shots' })) {
    if (/\.(json|jsonl)$/.test(file) && !/payloads.*\.jsonl$/.test(basename(file))) await scanEvidenceFile(file, 'sessions');
  }
  for (const file of walk(join(REPO, 'test', 'measurements'), { depth: 8 })) if (basename(file) === 'calls.jsonl') await scanEvidenceFile(file, 'measurements');
  scanGoldens(join(REPO, 'test', 'goldens', 'judge'));

  for (const record of requests.values()) {
    if (!record.use) record.use = goldenHashes.get(record.inputHash) ?? null;
  }
  const ringList = [...rings.values()];
  const requestList = [...requests.values()];
  await harnessFs.writeFile(join(OUT, 'rings.jsonl'), ringList.map((r) => JSON.stringify(r)).join('\n') + (ringList.length ? '\n' : ''));
  await harnessFs.writeFile(join(OUT, 'requests.jsonl'), requestList.map((r) => JSON.stringify(r)).join('\n') + (requestList.length ? '\n' : ''));

  const perUse = {};
  const use = (name) => perUse[name] ?? (perUse[name] = { ringCalls: 0, ringAnswered: 0, ringUsable: 0, ringFallbacks: {}, ringCached: 0, ringFirst: null, ringLast: null,
    requests: 0, requestsUsable: 0, requestsOverlapGolden: 0, requestFirst: null, requestLast: null, ringSourceKinds: {} });
  const span = (row, at, first, last) => { if (!at) return; if (!row[first] || at < row[first]) row[first] = at; if (!row[last] || at > row[last]) row[last] = at; };
  for (const r of ringList) {
    const row = use(r.use);
    row.ringCalls += 1;
    if (r.answered) row.ringAnswered += 1;
    if (r.usable) row.ringUsable += 1;
    if (r.cached) row.ringCached += 1;
    if (r.fallback) row.ringFallbacks[r.fallback] = (row.ringFallbacks[r.fallback] ?? 0) + 1;
    span(row, r.at, 'ringFirst', 'ringLast');
    for (const k of new Set(r.sources.map((s) => s.kind))) row.ringSourceKinds[k] = (row.ringSourceKinds[k] ?? 0) + 1;
  }
  for (const r of requestList) {
    const row = use(r.use ?? 'unmapped');
    row.requests += 1;
    if (r.usable) row.requestsUsable += 1;
    if (goldenHashes.has(r.inputHash)) row.requestsOverlapGolden += 1;
    span(row, r.at, 'requestFirst', 'requestLast');
  }
  const totals = {
    ringCalls: ringList.length, ringAnswered: ringList.filter((r) => r.answered).length, ringUsable: ringList.filter((r) => r.usable).length,
    requests: requestList.length, requestsUsable: requestList.filter((r) => r.usable).length,
    requestsOverlapGolden: requestList.filter((r) => goldenHashes.has(r.inputHash)).length,
  };
  const summary = {
    generatedAt: new Date().toISOString(), tool: 'scripts/spike/typesafe/judge-dataset.mjs',
    dedup: {
      rings: 'sha256 of [use, at, boundary, messageId, latencyMs, stateChars, questionCount, fallback, p]; the same row seen in a lane copy, a backup or an export counts once',
      requests: 'sha256 of stable JSON [state, questions] + served model; spike cache, matrix calls and goldens collapse',
      usable: 'ring answered: provider typesafe (or absent), model jev*, no fallback, not discarded, not a cache hit; ring usable: answered + p logged; request: answers present, model jev*',
    },
    totals, perUse, stats, lanesRoots: roots.length, ownerStRead: Boolean(ownerData && isDir(ownerData)),
  };
  await harnessFs.writeFile(join(OUT, 'summary.json'), `${JSON.stringify(summary, null, 1)}\n`);
  console.log(JSON.stringify({ out: relative(REPO, OUT), totals, filesScanned: stats.filesScanned, filesWithCalls: stats.filesWithCalls, skippedLarge: stats.skippedLarge, unparsable: stats.unparsable }, null, 1));
}

main().catch((error) => { console.error(error); process.exit(1); });
