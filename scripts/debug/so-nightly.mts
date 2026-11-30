import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, readFileSync, statfsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';
import { laneFs } from '../lib/laneSafety.mjs';
import { lanesRootFor, requireStRoot } from '../lib/stRoot.mjs';
import { killTree } from './lib/childTree.mts';
import { laneIssue, lanePorts } from './lib/laneRange.mts';
import { podTunnelPort, retargetPodUrls, retargetProfiles } from './lib/lanePods.mts';
import { kpiJumps, type KpiReport } from './lib/guardrailKpi.mts';
import { adolionSeedArgs, appendTrend, compareNights, foldRows, liveSuiteFromOutput, newestMtime, withoutStamps, NIGHTLY_SCHEMA, nightId, ownerPlaying, previousNight, renderDigest, type NightlyListRow, type NightlyResults, type RunRow, type Trend } from './lib/nightly.mts';
import { ackPaths, readAck } from './lib/sessionTails.mts';

const { appendFile, mkdir, rm, writeFile, createWriteStream } = laneFs;

const USAGE = `Usage: node scripts/debug/so-nightly.mts run [--dry-run] [--list <file>[:list]] [--lane <n>] [--pod <k>] [--repeat <n>]
                                            [--worktree <dir>] [--allow-load] [--skip-owner-check] [--wait-load-min <m>] [--no-archive]
       node scripts/debug/so-nightly.mts latest [--open]
       node scripts/debug/so-nightly.mts owner-check

v3.0 73 W-J (plan 72 G10): the nightly real-model regression batch on the rented box's GPU-1 lane server (pod k, tunnel
127.0.0.1:18080+k). Defaults: list nightly:nightly (test/batches/nightly.json), lane 96, pod 7, repeat 2, worktree
C:/dev/so-nightly. Evidence and digests go to <so-lanes>/nightly/<id>/ (private: outside the public repo), the trend to
<so-lanes>/nightly/trend.json.

run: preflight (owner not playing locally, box reachable over ssh, the GPU-1 llama-server healthy through the pod tunnel,
starting 'so-pod.mts up <k>' detached when only the tunnel is down, pod load under SO_MAX_LLM_LANES, disk); any failure writes
a "not run" digest and exits 0. Then: master built in the dedicated worktree (git checkout --detach master, worktree:setup,
SO_BUILD_TYPECHECK=0 npm run build: webpack only, not a gate); the lane re-seeded (st-lanes seed --fresh, pod <k> --from-local,
the owner's Vast controller URL 127.0.0.1:18890 moved to the pod tunnel too, then adolion-fresh seed --resume: images and
sprites off); journal and payload tails; st-lanes batch --bundle <worktree> over the list's scenario rows; script rows (the
live suite) through st-lanes run; so-kpi over the tails; comparison with the previous night (a GREEN row now RED or MIXED,
a live-suite tier now below its floor, a so-kpi jump); digest.md, results.json, kpi.json, trend.json, nightly/latest-digest.md (the tray opens it); so-evidence archive
--records-only --label nightly-<id>; the lane stopped. The pod server and tunnel stay up.
  --dry-run          preflight and plan only (written to <id>-dry/), nothing built, seeded or run
  --allow-load       pass --allow-load to the batch (pod over SO_MAX_LLM_LANES); otherwise the run waits --wait-load-min (60)
  --skip-owner-check run even while the owner seems to be playing locally (manual runs only)

latest: print the newest digest (not a dry run); --open opens it.
owner-check: print the owner-playing decision (exit 2 when playing).

Owner-playing rule (skip): the local controller (127.0.0.1:18888/health) has a text model loaded or text requests active or
waiting, or an owner ST chat file (data/default-user/chats, group chats) was written in the last 10 minutes.`;

const SELF = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LANES_ROOT = lanesRootFor(process.env, SELF);
const NIGHTLY_ROOT = resolve(LANES_ROOT, 'nightly');
const LATEST_DIGEST = 'latest-digest.md';
const CONTROLLER_HEALTH ='http://127.0.0.1:18888/health';
const FORBIDDEN_PORTS = [18888, 18889, 18890];
const MIN_FREE_GIB = 8;
const BATCH_TIMEOUT_MS = 4 * 3600_000;

const args = process.argv.slice(2);
const argValue = (name: string, fallback: string | null = null) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const sha256 = (path: string) => (existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null);
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function fetchJson(url: string, timeoutMs = 4000): Promise<Record<string, any> | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

interface Proc { code: number; output: string }

function runProc(file: string, argv: string[], { cwd = SELF, env = {}, log = null as string | null, timeoutMs = 0, echo = false } = {}): Promise<Proc> {
  return new Promise((done) => {
    const child = spawn(file, argv, { cwd, env: { ...process.env, ...env }, windowsHide: true, shell: false });
    let output = '';
    const take = (chunk: Buffer) => {
      output += chunk;
      if (echo) process.stdout.write(chunk);
      if (log) void appendFile(log, chunk).catch(() => undefined);
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    const timer = timeoutMs ? setTimeout(() => { output += `\n[so-nightly] timeout after ${timeoutMs} ms\n`; if (child.pid) void killTree(child.pid); }, timeoutMs) : null;
    child.on('error', (error) => { output += `\n${error.message}\n`; });
    child.on('close', (code) => { if (timer) clearTimeout(timer); done({ code: code ?? 1, output }); });
  });
}

const node = (script: string[], options: Parameters<typeof runProc>[2] = {}) => runProc(process.execPath, script, options);
const npmCli = () => resolve(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');

function laneEnv(n: number): Record<string, string> {
  const root = resolve(LANES_ROOT, String(n));
  return { ST_URL: `http://127.0.0.1:${lanePorts(n).st}/`, ST_DEBUG_CDP_PORT: String(lanePorts(n).cdp), SO_DEBUG_DIR: resolve(root, 'debug'), SO_LANE: String(n) };
}

function loadList(spec: string): { rows: NightlyListRow[]; path: string; name: string } {
  const [file, name = file] = spec.split(':');
  const path = isAbsolute(file) ? file : resolve(SELF, 'test', 'batches', `${file}.json`);
  const parsed = JSON.parse(readFileSync(path, 'utf-8'));
  const list = parsed?.lists?.[name];
  if (!list?.rows?.length) throw new Error(`${path} has no list ${name}`);
  return { rows: list.rows as NightlyListRow[], path, name };
}

function podTarget(k: number): Record<string, any> | null {
  try { return JSON.parse(readFileSync(resolve(LANES_ROOT, 'pods', String(k), 'target.json'), 'utf-8')); } catch { return null; }
}

function sshArgs(target: Record<string, any>, command: string): string[] {
  return ['-i', target.key ?? resolve(homedir(), '.ssh', 'id_ed25519_vast'), '-p', String(target.sshPort), '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20',
    ...(target.knownHosts ? ['-o', `UserKnownHostsFile=${target.knownHosts}`] : []), `${target.user ?? 'root'}@${target.host}`, command];
}

const sshBinary = () => {
  const windows = resolve(process.env.WINDIR ?? 'C:/Windows', 'System32', 'OpenSSH', 'ssh.exe');
  return process.platform === 'win32' && existsSync(windows) ? windows : 'ssh';
};

async function ownerDecision(): Promise<string | null> {
  const stRoot = requireStRoot(process.env, SELF);
  const user = resolve(stRoot, 'data', 'default-user');
  return ownerPlaying({ controller: await fetchJson(CONTROLLER_HEALTH, 3000), newestChatMs: newestMtime([resolve(user, 'chats'), resolve(user, 'group chats')]), now: Date.now() });
}

async function laneStatus(): Promise<Array<Record<string, any>>> {
  const out = await node([resolve(SELF, 'scripts/debug/st-lanes.mts'), 'status']);
  try { return JSON.parse(out.output.slice(out.output.indexOf('['))); } catch { return []; }
}

const podLoad = (lanes: Array<Record<string, any>>, pod: number, self: number) => lanes.filter((lane) => lane.serverUp && !lane.noModel && !lane.replay && lane.pod === pod && lane.lane !== self).map((lane) => Number(lane.lane));

function rewriteSettings(path: string, port: number): Promise<{ changed: number; forbidden: number[] }> {
  const raw = JSON.parse(readFileSync(path, 'utf-8'));
  const { next: profiled, changed } = retargetProfiles(raw, port, FORBIDDEN_PORTS);
  const { next, changed: echoes } = retargetPodUrls(profiled, port, FORBIDDEN_PORTS);
  return writeFile(path, JSON.stringify(next, null, 4), 'utf-8').then(() => ({ changed: changed.length + echoes.length, forbidden: forbiddenIn(path) }));
}

function forbiddenIn(path: string): number[] {
  const text = readFileSync(path, 'utf-8');
  return FORBIDDEN_PORTS.filter((port) => text.includes(`127.0.0.1:${port}`) || text.includes(`localhost:${port}`));
}

async function startTails(dir: string, lane: number) {
  const env = { ...process.env, ...laneEnv(lane) };
  const tails: Record<string, number> = {};
  for (const [name, script] of [['journal', ['scripts/debug/so-journal.mts', 'follow', '--out', resolve(dir, 'journal.jsonl'), '--ack']], ['payloads', ['scripts/debug/st-payload.mts', 'arm', '--persist', '--out', resolve(dir, 'payloads.jsonl'), '--ack']]] as const) {
    const log = await laneFs.open(resolve(dir, `tail-${name}.log`), 'a');
    const child = spawn(process.execPath, [...script], { cwd: SELF, env, stdio: ['ignore', log.fd, log.fd], windowsHide: true, detached: false });
    tails[name] = child.pid ?? 0;
  }
  const deadline = Date.now() + 90_000;
  const ready: Record<string, boolean> = { journal: false, payloads: false };
  while (Date.now() < deadline && !(ready.journal && ready.payloads)) {
    ready.journal = Boolean(await readAck(ackPaths(resolve(dir, 'journal.jsonl')).ready));
    ready.payloads = Boolean(await readAck(ackPaths(resolve(dir, 'payloads.jsonl')).ready));
    await sleep(1000);
  }
  return { pids: tails, ready };
}

async function stopTails(dir: string, pids: Record<string, number>) {
  for (const file of ['journal.jsonl', 'payloads.jsonl']) await writeFile(ackPaths(resolve(dir, file)).drain, new Date().toISOString(), 'utf-8').catch(() => undefined);
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const drained = await Promise.all(['journal.jsonl', 'payloads.jsonl'].map((file) => readAck(ackPaths(resolve(dir, file)).drained)));
    if (drained.every(Boolean)) break;
    await sleep(1000);
  }
  for (const pid of Object.values(pids)) if (pid) await killTree(pid);
  for (const file of ['journal.jsonl', 'payloads.jsonl']) for (const ack of Object.values(ackPaths(resolve(dir, file)))) await rm(ack, { force: true });
}

function runnerFailures(status: string, dir: string | null): string[] {
  if (status === 'GREEN' || !dir || !existsSync(resolve(dir, 'runner.log'))) return [];
  return withoutStamps(readFileSync(resolve(dir, 'runner.log'), 'utf-8')).split(/\r?\n/).filter((line) => /\bFAIL\b/.test(line) && !/"failed"/.test(line)).slice(0, 3).map((line) => line.trim().slice(0, 200));
}

async function gzipFile(path: string) {
  if (!existsSync(path)) return null;
  await pipeline(createReadStream(path), createGzip(), createWriteStream(`${path}.gz`));
  await rm(path, { force: true });
  return `${path}.gz`;
}

function newBatchSummaries(before: Set<string>, lane: number): Array<Record<string, any>> {
  return readdirSync(LANES_ROOT).filter((name) => /^batch-.*\.json$/.test(name) && !before.has(name)).sort()
    .map((name) => { try { return JSON.parse(readFileSync(resolve(LANES_ROOT, name), 'utf-8')); } catch { return null; } })
    .filter((summary) => summary && Array.isArray(summary.lanes) && summary.lanes.includes(lane));
}

const batchNames = () => new Set(existsSync(LANES_ROOT) ? readdirSync(LANES_ROOT).filter((name) => /^batch-.*\.json$/.test(name)) : []);

async function finish(dir: string, results: NightlyResults, log: (line: string) => Promise<void>) {
  results.endedAt = new Date().toISOString();
  await mkdir(dir, { recursive: true });
  await writeFile(resolve(dir, 'results.json'), JSON.stringify(results, null, 2), 'utf-8');
  const digest = renderDigest(results);
  await writeFile(resolve(dir, 'digest.md'), digest, 'utf-8');
  if (!results.dryRun) {
    const trendPath = resolve(NIGHTLY_ROOT, 'trend.json');
    const trend = existsSync(trendPath) ? JSON.parse(readFileSync(trendPath, 'utf-8')) as Trend : null;
    await writeFile(trendPath, JSON.stringify(appendTrend(trend, results), null, 1), 'utf-8');
    await writeFile(resolve(NIGHTLY_ROOT, 'latest.json'), JSON.stringify({ id: results.id, ran: results.ran, digest: resolve(dir, 'digest.md'), at: results.endedAt }, null, 2), 'utf-8');
    await writeFile(resolve(NIGHTLY_ROOT, LATEST_DIGEST), digest, 'utf-8');
  }
  await log(`digest ${resolve(dir, 'digest.md')}`);
  console.log(digest);
}

async function run() {
  const dryRun = args.includes('--dry-run');
  const lane = Number(argValue('--lane', process.env.SO_NIGHTLY_LANE ?? '96'));
  const pod = Number(argValue('--pod', '7'));
  const repeat = Math.max(1, Number(argValue('--repeat', '2')) || 2);
  const worktree = resolve(argValue('--worktree', 'C:/dev/so-nightly')!);
  const listSpec = argValue('--list', 'nightly:nightly')!;
  const allowLoad = args.includes('--allow-load');
  const maxLanes = Number(process.env.SO_MAX_LLM_LANES ?? 2);
  const started = new Date();
  await mkdir(NIGHTLY_ROOT, { recursive: true });
  const id = `${nightId(started, (candidate) => existsSync(resolve(NIGHTLY_ROOT, dryRun ? `${candidate}-dry` : candidate)))}${dryRun ? '-dry' : ''}`;
  const dir = resolve(NIGHTLY_ROOT, id);
  await mkdir(dir, { recursive: true });
  const logPath = resolve(dir, 'nightly.log');
  const log = async (line: string) => { const text = `${new Date().toISOString()} ${line}`; console.log(text); await appendFile(logPath, `${text}\n`); };
  const stRoot = requireStRoot(process.env, SELF);
  const ownerSettings = resolve(stRoot, 'data', 'default-user', 'settings.json');
  const ownerHashBefore = sha256(ownerSettings);
  const list = loadList(listSpec);
  const results: NightlyResults = {
    schema: NIGHTLY_SCHEMA, id, ran: false, ...(dryRun ? { dryRun: true } : {}), reason: null, startedAt: started.toISOString(), endedAt: null, list: `${listSpec} (${list.rows.length} rows, repeat ${repeat})`,
    lane, pod, build: null, preflight: {}, rows: [], liveSuite: null, kpi: null, comparison: null, ownerSettingsChanged: null, archive: null, notes: [],
  };
  const notRun = async (reason: string) => {
    results.reason = reason;
    await log(`not run: ${reason}`);
    results.ownerSettingsChanged = sha256(ownerSettings) !== ownerHashBefore;
    await finish(dir, results, log);
  };

  const laneProblem = laneIssue(lane);
  if (laneProblem || lane === 0) return notRun(`lane ${lane}: ${laneProblem ?? 'lane 0 is the owner\'s'}`);
  if (lanePorts(lane).st === 8000) return notRun('the nightly lane would use the owner ST port');

  if (!args.includes('--skip-owner-check')) {
    const playing = await ownerDecision();
    results.preflight.owner = playing ?? 'idle';
    if (playing) return notRun(`owner playing locally: ${playing}`);
  } else results.preflight.owner = 'check skipped (--skip-owner-check)';

  const target = podTarget(pod);
  if (!target) return notRun(`pod ${pod} has no target.json under ${resolve(LANES_ROOT, 'pods', String(pod))} (so-pod.mts target ${pod} ...)`);
  const box = await runProc(sshBinary(), sshArgs(target, `nvidia-smi --query-gpu=index,memory.used,utilization.gpu --format=csv,noheader; curl -s -m 5 http://127.0.0.1:${target.remotePort ?? 8080}/health`), { timeoutMs: 60_000 });
  results.preflight.box = { code: box.code, host: `${target.host}:${target.sshPort}`, out: box.output.trim().split(/\r?\n/).filter((line) => line && !/Welcome to vast|Have fun|authentication fails/.test(line)).slice(0, 6) };
  if (box.code !== 0 && !/status/.test(box.output)) return notRun(`the Vast box is unreachable over ssh (${target.host}:${target.sshPort}, exit ${box.code}: ${box.output.trim().split(/\r?\n/).at(-1) ?? ''})`);
  const remoteOk = /"status"\s*:\s*"ok"/.test(box.output);
  const tunnelUrl = `http://127.0.0.1:${podTunnelPort(pod)}/health`;
  let health = await fetchJson(tunnelUrl);
  if (health?.status !== 'ok') {
    if (!remoteOk) return notRun(`the GPU-1 lane llama-server on the box (127.0.0.1:${target.remotePort}) is not healthy: ${box.output.trim().split(/\r?\n/).at(-1) ?? 'no answer'}`);
    if (dryRun) return notRun(`dry run: the pod ${pod} tunnel (${tunnelUrl}) is down; a real run would start so-pod.mts up ${pod} detached`);
    await log(`tunnel ${tunnelUrl} down, server up on the box: starting so-pod.mts up ${pod} detached`);
    const upLog = await laneFs.open(resolve(dir, `so-pod-up-${pod}.log`), 'a');
    const child = spawn(process.execPath, [resolve(SELF, 'scripts/debug/so-pod.mts'), 'up', String(pod)], { cwd: SELF, detached: true, stdio: ['ignore', upLog.fd, upLog.fd], windowsHide: true });
    child.unref();
    results.notes.push(`started so-pod.mts up ${pod} (pid ${child.pid}); left running`);
    for (let waited = 0; waited < 180_000 && health?.status !== 'ok'; waited += 5000) { await sleep(5000); health = await fetchJson(tunnelUrl); }
    if (health?.status !== 'ok') return notRun(`the pod ${pod} tunnel did not come up within 3 min after so-pod.mts up ${pod}`);
  }
  results.preflight.server = { tunnel: tunnelUrl, health: health?.status ?? null };

  let busy = podLoad(await laneStatus(), pod, lane);
  results.preflight.podLanes = busy;
  if (busy.length >= maxLanes && !allowLoad) {
    if (dryRun) return notRun(`dry run: pod ${pod} already has ${busy.length} model lane(s) up (${busy.join(', ')}), SO_MAX_LLM_LANES ${maxLanes}: a real run waits up to ${argValue('--wait-load-min', '60')} min`);
    const waitMs = Number(argValue('--wait-load-min', '60')) * 60_000;
    await log(`pod ${pod} full (${busy.join(', ')}): waiting up to ${waitMs / 60000} min`);
    for (let waited = 0; waited < waitMs && busy.length >= maxLanes; waited += 300_000) { await sleep(300_000); busy = podLoad(await laneStatus(), pod, lane); }
    if (busy.length >= maxLanes) return notRun(`pod ${pod} stayed full: model lanes ${busy.join(', ')} up (SO_MAX_LLM_LANES ${maxLanes})`);
  }
  if (busy.length >= maxLanes) results.notes.push(`ran with --allow-load: pod ${pod} also served lanes ${busy.join(', ')}`);

  const freeGiB = (() => { try { const stats = statfsSync(LANES_ROOT); return Math.round((stats.bavail * stats.bsize) / 2 ** 30); } catch { return null; } })();
  results.preflight.freeGiB = freeGiB;
  if (freeGiB !== null && freeGiB < MIN_FREE_GIB) return notRun(`only ${freeGiB} GiB free on the lanes drive (need ${MIN_FREE_GIB})`);

  const scenarioRows = list.rows.filter((row) => row.kind === 'scenario');
  const scriptRows = list.rows.filter((row) => row.kind === 'script');
  const scenarioPath = (row: NightlyListRow) => [resolve(worktree, row.target), resolve(SELF, row.target)].find((path) => existsSync(path)) ?? resolve(worktree, row.target);
  if (dryRun) {
    results.preflight.plan = { scenarios: scenarioRows.map((row) => `${row.id}: ${scenarioPath(row)} x${repeat}`), scripts: scriptRows.map((row) => `${row.id}: ${row.target}`) };
    return notRun(`dry run: preflight ok; a real run builds master in ${worktree}, re-seeds lane ${lane} on pod ${pod} and runs ${scenarioRows.length} scenario row(s) x${repeat} + ${scriptRows.length} script row(s)`);
  }

  try {
    await log(`build master in ${worktree}`);
    if (!existsSync(worktree)) {
      const added = await runProc('git', ['-C', SELF, 'worktree', 'add', '--detach', worktree, 'master'], { log: logPath });
      if (added.code !== 0) return notRun(`git worktree add ${worktree} failed`);
    }
    const checkout = await runProc('git', ['-C', worktree, 'checkout', '--detach', 'master'], { log: logPath });
    if (checkout.code !== 0) return notRun(`git checkout --detach master in ${worktree} failed: ${checkout.output.trim().split(/\r?\n/).at(-1)}`);
    const setup = await node([npmCli(), 'run', 'worktree:setup'], { cwd: worktree, log: logPath });
    if (setup.code !== 0) return notRun('npm run worktree:setup failed in the nightly worktree');
    const build = await node([npmCli(), 'run', 'build'], { cwd: worktree, env: { SO_BUILD_TYPECHECK: '0' }, log: logPath, timeoutMs: 30 * 60_000 });
    const commit = (await runProc('git', ['-C', worktree, 'rev-parse', 'HEAD'])).output.trim();
    let bundle: string | null = null;
    try { bundle = JSON.parse(readFileSync(resolve(worktree, 'dist', 'manifest.json'), 'utf-8'))?.bundle?.sha256 ?? null; } catch {}
    results.build = { commit, bundle, worktree };
    if (build.code !== 0) { results.ran = true; results.reason = `master ${commit.slice(0, 9)} does not build (exit ${build.code}); see nightly.log`; results.comparison = { against: null, regressions: [`build: master ${commit.slice(0, 9)} does not build`], fixed: [], newRows: [], kpiFlags: [] }; await finish(dir, results, log); return; }

    const lanes = (script: string[], extra: Parameters<typeof runProc>[2] = {}) => node([resolve(SELF, 'scripts/debug/st-lanes.mts'), ...script], { log: logPath, ...extra });
    await log(`seed lane ${lane} (fresh copy, pod ${pod}, adolion-fresh)`);
    await lanes(['stop', String(lane)]);
    const seeded = await lanes(['seed', String(lane), '--fresh']);
    if (seeded.code !== 0) return notRun(`st-lanes seed ${lane} --fresh failed`);
    const pointed = await lanes(['pod', String(lane), String(pod), '--from-local', '--pod-id', String(target.podId ?? `pod-${pod}`)]);
    if (pointed.code !== 0) return notRun(`st-lanes pod ${lane} ${pod} --from-local failed`);
    const settingsPath = resolve(LANES_ROOT, String(lane), 'data', 'default-user', 'settings.json');
    const moved = await rewriteSettings(settingsPath, podTunnelPort(pod));
    results.preflight.urls = { moved: moved.changed };
    if (moved.forbidden.length) return notRun(`lane ${lane} settings still name ${moved.forbidden.join(', ')} after the pod rewrite (refused: would reach the owner's controller)`);
    const fresh = await node(adolionSeedArgs(resolve(SELF, 'scripts/debug/adolion-fresh.mts'), lane, worktree), { log: logPath, timeoutMs: 60 * 60_000 });
    if (fresh.code !== 0) return notRun(`adolion-fresh seed ${lane} --resume failed (exit ${fresh.code}): ${fresh.output.trim().split(/\r?\n/).slice(-2).join(' / ')}`);
    const after = forbiddenIn(settingsPath);
    if (after.length) { await lanes(['stop', String(lane)]); return notRun(`lane ${lane} settings name ${after.join(', ')} after adolion-fresh (refused, lane stopped)`); }

    await log('tails: journal + payloads');
    const tails = await startTails(dir, lane);
    if (!tails.ready.journal || !tails.ready.payloads) results.notes.push(`a tail did not acknowledge (journal ${tails.ready.journal}, payloads ${tails.ready.payloads}): KPIs may be partial`);

    const runs: RunRow[] = [];
    try {
      if (scenarioRows.length) {
        const before = batchNames();
        const items = scenarioRows.map(scenarioPath);
        await log(`batch: ${items.length} scenario(s) x${repeat} on lane ${lane}`);
        const batch = await lanes(['batch', '--lanes', String(lane), '--repeat', String(repeat), '--bundle', worktree, ...(allowLoad ? ['--allow-load'] : []), ...items], { timeoutMs: BATCH_TIMEOUT_MS });
        const summaries = newBatchSummaries(before, lane);
        if (!summaries.length) results.notes.push(`the batch wrote no summary (exit ${batch.code}): ${batch.output.trim().split(/\r?\n/).slice(-2).join(' / ')}`);
        for (const summary of summaries) {
          for (const row of summary.results ?? []) {
            const match = scenarioRows.find((candidate) => resolve(scenarioPath(candidate)) === resolve(row.item));
            runs.push({ id: match?.id ?? String(row.item), run: Number(row.run), status: String(row.status), ms: Number(row.ms ?? 0), failures: row.failures?.length ? row.failures : runnerFailures(row.status, row.evidence?.dir ?? null), dir: row.evidence?.dir ?? null });
          }
        }
      }
      for (const row of scriptRows) {
        const script = row.target.replace(/^node\s+/, '').split(/\s+/);
        await log(`script row ${row.id}: ${script.join(' ')}`);
        const began = Date.now();
        const out = await lanes(['run', String(lane), '--', ...script], { timeoutMs: 90 * 60_000 });
        const rowDir = out.output.match(/^evidence: (\S+)/m)?.[1] ?? null;
        runs.push({ id: row.id, run: 1, status: out.code === 0 ? 'GREEN' : 'RED', ms: Date.now() - began, failures: withoutStamps(out.output).split(/\r?\n/).filter((line) => /^(?:FAIL|NOT GREEN|ERROR)/.test(line)).slice(0, 6), dir: rowDir });
        if (/so-live-suite/.test(row.target)) results.liveSuite = liveSuiteFromOutput(out.output, out.code, rowDir);
      }
    } finally {
      await stopTails(dir, tails.pids);
    }
    results.ran = true;
    results.rows = foldRows(list.rows, runs);

    const previous = previousNight(NIGHTLY_ROOT, id);
    let kpiFlags: string[] = [];
    if (existsSync(resolve(dir, 'journal.jsonl'))) {
      try {
        const { kpiReport } = await import('./so-kpi.mts');
        const report = await kpiReport(dir) as KpiReport;
        await writeFile(resolve(dir, 'kpi.json'), JSON.stringify(report, null, 1), 'utf-8');
        results.kpi = { replies: report.totals.replies, generations: report.totals.generations, rates: report.totals.rates, journalUnique: Number(report.source?.unique ?? 0) || null };
        const previousKpi = previous ? resolve(NIGHTLY_ROOT, previous.id, 'kpi.json') : null;
        if (previousKpi && existsSync(previousKpi)) kpiFlags = kpiJumps(report, JSON.parse(readFileSync(previousKpi, 'utf-8')) as KpiReport);
      } catch (error) {
        results.notes.push(`so-kpi failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    await gzipFile(resolve(dir, 'payloads.jsonl'));
    results.comparison = compareNights(results, previous, kpiFlags);

    if (!args.includes('--no-archive')) {
      await writeFile(resolve(dir, 'results.json'), JSON.stringify(results, null, 2), 'utf-8');
      await writeFile(resolve(dir, 'digest.md'), renderDigest(results), 'utf-8');
      const label = `nightly-${id}`;
      const archive = await node([resolve(SELF, 'scripts/debug/so-evidence.mts'), 'archive', '--label', label, '--lanes', String(lane), '--since', results.startedAt, '--records-only', '--allow-incomplete', '--with', dir], { log: logPath });
      results.archive = archive.code === 0 ? `${label} (so-sessions evidence/phase-c/${label}; commit with npm run sessions:archive)` : `archive failed (exit ${archive.code}): ${archive.output.trim().split(/\r?\n/).at(-1)}`;
    }
  } finally {
    await node([resolve(SELF, 'scripts/debug/st-lanes.mts'), 'stop', String(lane)], { log: logPath }).catch(() => undefined);
    results.ownerSettingsChanged = sha256(ownerSettings) !== ownerHashBefore;
  }
  await finish(dir, results, log);
}

function latest(): string | null {
  const pointer = resolve(NIGHTLY_ROOT, 'latest.json');
  if (existsSync(pointer)) {
    try { const digest = JSON.parse(readFileSync(pointer, 'utf-8')).digest; if (digest && existsSync(digest)) return digest; } catch {}
  }
  if (!existsSync(NIGHTLY_ROOT)) return null;
  const dirs = readdirSync(NIGHTLY_ROOT).filter((name) => !name.endsWith('-dry') && existsSync(join(NIGHTLY_ROOT, name, 'digest.md')))
    .sort((left, right) => statSync(join(NIGHTLY_ROOT, left, 'digest.md')).mtimeMs - statSync(join(NIGHTLY_ROOT, right, 'digest.md')).mtimeMs);
  return dirs.length ? join(NIGHTLY_ROOT, dirs.at(-1)!, 'digest.md') : null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const command = args[0];
  if (command === 'run') {
    run().then(() => { process.exitCode = 0; }, (error) => { console.error(error instanceof Error ? error.stack : error); process.exitCode = 1; });
  } else if (command === 'latest') {
    const path = latest();
    if (!path) { console.log('no nightly digest yet'); process.exitCode = 1; }
    else {
      console.log(path);
      if (args.includes('--open')) spawn('cmd', ['/c', 'start', '', path], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    }
  } else if (command === 'owner-check') {
    ownerDecision().then((playing) => { console.log(playing ? `playing: ${playing}` : 'idle'); process.exitCode = playing ? 2 : 0; });
  } else {
    console.log(USAGE);
    process.exitCode = command === '--help' || command === '-h' ? 0 : 1;
  }
}
