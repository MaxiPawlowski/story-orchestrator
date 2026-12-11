import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { freemem } from 'node:os';
import { PROJECT_ROOT } from './lib/connection.mts';
import { diskBuildIssue } from './lib/servedBundle.mts';
import { lanesRootFor, requireStRoot } from './../lib/stRoot.mjs';
import { assertLaneDir, assertServedTree, laneFs, linksUnder } from './../lib/laneSafety.mjs';
import { swipesOn } from './lib/adolionFresh.mts';
import { isLaneNumber, laneIssue, lanePortIssue, lanePorts } from './lib/laneRange.mts';
import { holderSummary, portHolder, portOwnership } from './lib/lanePortOwner.mts';
import { firewalledServerEnv, laneExtraPorts, LOCAL_CONTROLLER_PORT, judgeEnabledIn, NO_MODEL_BACKUP, NO_MODEL_SETTINGS_BACKUP, OFFLINE_ENV, offlineProblems, offlineSettings, remoteAuthoringOn, stripModelSecrets, withJudgeEnabled, withRemoteAuthoringOff, withRemoteAuthoringRestored } from './lib/laneModel.mts';
import { judgeShareEnv, LANE_POD_FILE, laneLogEnv, parsePodArg, podLoadProblem, podPortsIn, podTunnelPort, readLanePod, retargetPodUrls, retargetProfiles } from './lib/lanePods.mts';
import { ROW_DIR_ENV } from './lib/pageCapture.mts';
import { ramGateBytes, waitForFreeRam, type RamPause } from './lib/ramGate.mts';
import { collectRowEvidence, fileSize, recordPathsIn, reloadProblem, ROW_FILES, rowDirName, rowFailuresIn, type RowLane } from './lib/rowEvidence.mts';
import { guardChildren } from './lib/childTree.mts';
import { parseModelFilter } from './lib/modelClass.mts';
import { batchReplayPlan, LANE_REPLAY_FILE, readLaneReplay, replayProfiles, replayStorePath, replayUrlsIn, restoreProfiles, type BatchReplayPlan } from './lib/laneReplay.mts';
import { beginSession, DEFAULT_REPLAY_URL, endSession, laneSession, replayEnv, replayRowVerdict, replayStatus } from './lib/replayClient.mts';
import { REPLAY_PORT, type SessionStats } from './lib/replayStore.mts';
import { listPlanLines, loadBatchLists, parseListSpec, selectList, type ListSelection } from './lib/batchLists.mts';
import { journeyArmProblems, splitJourneyItem } from './lib/journeyArm.mts';
import { BUNDLE_ROUTE_READY, copyBundle, LANE_BUNDLE_FILE, liveLaneBundle, readLaneBundle, rowBundleProblems, writeLaneBundle, type LaneBundle, type RowBundle } from './lib/laneBundle.mts';

const USAGE = `Usage: node scripts/debug/st-lanes.mts <command> [...]

Parallel live runs. A lane is its own SillyTavern server (own port, own data root seeded from the
install) and its own browser, so install-wide state (extension settings, story library, lorebook
selection, judge settings) never crosses lanes and journeys can run side by side. The model backend
is shared: llama-server serves LLM_PARALLEL requests at once and queues the rest.

  seed <n...> [--fresh] [--slim] copy data/default-user into lane n (skips backups, vectors, thumbnails; --slim also
                               skips each card's sprite folder, for a no-model lane on a short disk); with
                               SO_LANE_OFFLINE=1 the copy is made offline: every loopback URL in settings.json
                               but the lane's own (local model servers, a GPU controller, ComfyUI) points at the
                               closed port 18079, model keys are removed as no-model does, no default persona (the first persona, user-default.png), judge, images, sprites
                               and ST's Image Generation extension off; start refuses it if that no longer holds and
                               starts its server without server plugins (the GPU plugin forwards to a controller
                               named in the shared plugin config, the media plugin to ComfyUI)
  start <n...> [--headed] [--judge-lanes <k>] [--allow-local]
                               --allow-local (opt-in, this start only): the lane's firewall also lets it reach the local
                               GPU controller on 127.0.0.1:18888 (its profiles must point there; images stay off)
                               start lane n's server (port ${'8100+n'}) and browser (CDP ${'9300+n'}); --judge-lanes
                               gives its judge plugin 1/k of the TypeSafe account (every lane's plugin limits
                               itself alone, so k judge lanes would otherwise ask for k accounts)
  stop <n...>                  stop lane n's browser and server
  status                       list lanes and whether each is up
  env <n>                      print the environment that points a debug script at lane n
  run <n> [--allow-load] [--evidence] -- <node script args> run one debug script against lane n (an integration play or a
                               B1 measurement run, so-b1-*.mts, is refused under the same lane-load rule as batch).
                               Its output, page capture, server log slice and (pod lanes) tunnel + pod windows land in
                               <lane>/debug/runs/<stamp>-<script>/; for a B1 model run, an integration play or with
                               --evidence a missing piece exits 3 (INCOMPLETE). [--bundle staged|<dir>] freezes the lane
                               first (reload the page in the script); bundle.json in the run dir records the bundle the page
                               is served at start and end, and a bundle that moved during the run exits 3
  replay <n...> on|off         point stopped lane n's llama.cpp profiles (and ST's llama.cpp server URL) at the replay backend
                               (so-replay.mts, 127.0.0.1:${REPLAY_PORT}/lane/<n>), recorded in <lane>/${LANE_REPLAY_FILE}; off puts the old URLs
                               back. start then lets the lane's firewall reach the replay port
  no-model <n>                 make stopped lane n a no-model lane: api keys removed from its secrets.json
                               copy (backup kept), judge off, and the features that call remote authoring
                               models on their own (living director, branching, prefetch, create, briefing
                               draft, reply polish) off, read back (prior values kept in so-no-model-settings.json;
                               re-running it on a no-model lane re-applies the settings); the no-LLM scenarios with requires.lane no-model
  restore-model <n>            put stopped lane n's secrets back from that backup, switch the judge on and restore those features
  pod <n> <k|cloud> [--pod-id <id>] [--from-local]
                               point stopped lane n's pod-tunnel profiles (loopback 18080-18089) at pod k's
                               tunnel port 18080+k and record it in <lane>/pod.json; cloud points them at a
                               closed port (18079), so a cloud-only lane fails loudly on any pod call and
                               counts on no pod. The lane-load rule counts model lanes per pod. --from-local also moves
                               URLs at the local controller (127.0.0.1:18888, a lane seeded from today's install) to the pod
  bundle <n...> freeze [--from staged|<dir>] | off | status
                               freeze the extension bundle running lane n's page loads: a copy goes to <lane>/bundle/<sha>/
                               and a detached so-bundle-route.mts holds a browser-context route in the lane browser that
                               answers every /scripts/extensions/third-party/story-orchestrator/ request from it (ST's
                               static public/ handler always wins over a user extension folder, so the copy cannot be
                               served by the lane server), so an npm run stage of master no longer changes a running
                               batch. --from staged (default) copies what the ST tree serves now; <dir> is a built checkout
                               or worktree (its dist/ through the release allowlist) or a staged slot. Recorded in
                               <lane>/bundle.json (pid of the route); the route ends with the lane browser (re-freeze after
                               a lane restart). Reload the lane page afterwards (batch --bundle does). off stops the route;
                               status reads what the page is served now
  batch --lanes 1,2 [--repeat 2] [--strict] [--group <id>] [--wi-gating scan|file] [--model <classes>] [--fresh-page] [--allow-load]
        [--bundle staged|<dir>]
                               --bundle freezes every batch lane first (bundle freeze) and reloads each lane page before its
                               first row. Every row records bundle {frozen, start, end} (the served bundle sha at the row's
                               start and end); a row that started off the frozen bundle or whose served bundle moved during
                               it is INCOMPLETE
        [--replay <store> [--live-misses] | --record <store> [--upstream http://127.0.0.1:18888]] [--list <file>[:list,...]] <item...>
                               run items across lanes, one at a time per lane; an item is a journey
                               id (J3) or a scenario file (test/scenarios/x.json). --repeat runs each
                               item that many times back to back on the SAME lane (--fresh-page also reloads
                               the page before every row's first run), so "twice" stays
                               "two consecutive runs on one install". Refused while more than
                               SO_MAX_LLM_LANES (default 2) lanes with a model are up on one pod: on 2026-10-03 five
                               LLM lanes on one pod made a 4-token completion take 56 s and turned
                               backend latency into red runs (T7 SUITE.md finding 4). No-model lanes do
                               not count; --allow-load overrides. Each row gets <lane>/debug/batch/<stamp>/<item>-run<k>/:
                               runner.log, record.json (the runner's result, safe from debug-dir rotation),
                               page.jsonl + page-summary.json (console errors, page errors, failed /api requests),
                               server.log (the lane server log written during the row), and on a pod lane
                               tunnel.json + pod.json (so-pod.mts up's tunnel events and pod samples for the row
                               window); evidence.json says what is missing. A row with missing evidence is
                               INCOMPLETE and never counts as green. With SO_MIN_FREE_RAM_GIB=<g> each row first
                               waits (polling every 60 s, each pause logged and kept in the row's result) until
                               free physical RAM is at least g GiB.
                               --replay <store> (class R, v3.0 F1): every lane must be a replay lane (replay <n> on); the
                               replay backend is started on the store unless one already serves it, and each row runs as
                               its own replay session (lane-<n>, row <item>#<run>): replay.json in the row dir counts
                               replayed, static, live, recorded and refused requests per step; a refused request (no
                               recording, never invented) makes the row INCOMPLETE. --model defaults to any (a none
                               row's no-model probe would reach the replay backend: run none rows on no-model lanes) and
                               judged is refused (a replay repeats what a model wrote, it cannot judge it again); a judged
                               check pulled in by dependsOn replays as plumbing. Replay lanes do not count toward the
                               model-lane limit. --live-misses (mixed) sends unrecorded requests to the live model and
                               records them; --record <store> forwards every request to --upstream and records it (both
                               need model lanes and count toward the limit).
                               --list <file>[:list,...] adds the journey and scenario rows of test/batches/<file>.json (all
                               its lists, or the named ones) whose class --model selects; script rows are printed to run
                               separately (st-lanes.mts run), missing or other-branch rows are named, never run`;

const ST_ROOT = requireStRoot(process.env, PROJECT_ROOT);
// Outside the ST tree on purpose: a lane's data root holds a copy of secrets.json, and everything under
// public/ (this extension's .debug included) is served over HTTP by the running SillyTavern.
const LANES_ROOT = lanesRootFor(process.env, PROJECT_ROOT);
const SKIP_SEED = new Set(['backups', 'vectors', 'thumbnails']);
const { cp, mkdir, open, rm, writeFile, createWriteStream } = laneFs;

const lanePaths = (n: number) => {
  const root = resolve(LANES_ROOT, String(n));
  return { root, data: resolve(root, 'data'), debug: resolve(root, 'debug'), pid: resolve(root, 'server.pid'), log: resolve(root, 'server.log'), port: lanePorts(n).st, cdp: lanePorts(n).cdp };
};

export const laneEnv = (n: number): Record<string, string> => {
  const lane = lanePaths(n);
  return { ST_URL: `http://127.0.0.1:${lane.port}/`, ST_DEBUG_CDP_PORT: String(lane.cdp), SO_DEBUG_DIR: lane.debug, SO_LANE: String(n) };
};

export function refuseReservedLanes(lanes: number[]): number[] {
  const issues = lanes.map((n) => laneIssue(n)).filter((issue): issue is string => issue !== null);
  if (issues.length) throw new Error(issues.join('; '));
  return lanes;
}

const laneNumbers = (args: string[]) => refuseReservedLanes(args.filter((arg) => /^\d+$/.test(arg)).map(Number).filter(isLaneNumber));

function argValue(name: string, fallback: string | null = null) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function isUp(port: number) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) });
    return response.ok;
  } catch {
    return false;
  }
}

async function laneServer(n: number) {
  const lane = lanePaths(n);
  if (!(await isUp(lane.port))) return { up: false, heldBy: null };
  const holder = await portHolder(lane.port);
  const pid = Number(await readFile(lane.pid, 'utf-8').catch(() => ''));
  const owner = portOwnership(holder, { data: lane.data, pid: Number.isInteger(pid) && pid > 0 ? pid : null });
  return owner === 'other' ? { up: false, heldBy: holderSummary(holder) } : { up: true, heldBy: null };
}

const heldByMessage = (n: number, port: number, heldBy: ReturnType<typeof holderSummary>) => `lane ${n}'s port ${port} is held by another server (pid ${heldBy.pid ?? '?'}${heldBy.dataRoot ? `, data root ${heldBy.dataRoot}` : `, ${heldBy.commandLine ?? 'command line unreadable'}`}), not this lane root (${LANES_ROOT}); stop that server or use another lane`;

export function createLineStamper(onLine: (line: string) => void, now: () => Date = () => new Date()) {
  let partial = '';
  return {
    push(chunk: string) {
      const lines = (partial + chunk).split(/\r?\n/);
      partial = lines.pop() ?? '';
      for (const line of lines) onLine(`${now().toISOString()} ${line}`);
    },
    end() {
      if (partial) onLine(`${now().toISOString()} ${partial}`);
      partial = '';
    },
  };
}

const liveChildren = new Set<ChildProcess>();
let childGuard: { release(): void } | null = null;

function runNode(args: string[], env: Record<string, string>, { logPath, echo = false }: { logPath?: string; echo?: boolean } = {}): Promise<{ code: number; output: string }> {
  childGuard ??= guardChildren(() => [...liveChildren], { watchParent: process.env.SO_DETACHED_RUN !== '1' });
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { cwd: PROJECT_ROOT, env: { ...process.env, ...env }, windowsHide: true });
    liveChildren.add(child);
    const log = logPath ? createWriteStream(logPath, { encoding: 'utf-8' }) : null;
    const emit = (line: string) => {
      log?.write(`${line}\n`);
      if (echo) process.stdout.write(`${line}\n`);
    };
    const out = createLineStamper(emit);
    const err = createLineStamper(emit);
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; out.push(String(chunk)); });
    child.stderr.on('data', (chunk) => { output += chunk; err.push(String(chunk)); });
    child.on('close', (code) => {
      liveChildren.delete(child);
      out.end();
      err.end();
      const finish = () => done({ code: code ?? 1, output });
      if (log) log.end(finish);
      else finish();
    });
  });
}

async function seed(n: number, fresh: boolean) {
  const lane = lanePaths(n);
  const target = resolve(lane.data, 'default-user');
  assertServedTree(ST_ROOT);
  assertLaneDir(target);
  if (existsSync(target) && !fresh) return { lane: n, seeded: false, reason: 'already seeded (pass --fresh to re-copy)' };
  if (fresh) await rm(lane.data, { recursive: true, force: true });
  await rm(resolve(lane.root, OFFLINE_MARKER), { force: true });
  const source = resolve(ST_ROOT, 'data', 'default-user');
  await mkdir(lane.data, { recursive: true });
  const sprites = resolve(source, 'characters');
  const slim = process.argv.includes('--slim');
  await cp(source, target, { recursive: true, filter: (path) => (!SKIP_SEED.has(basename(path)) || resolve(path, '..') !== source) && !(slim && resolve(path, '..') === sprites && statSync(path).isDirectory()) });
  const links = linksUnder(target);
  if (links.length) throw new Error(`lane ${n}: the seed left links in ${target} (${links.slice(0, 3).join(', ')}); refused`);
  assertLaneDir(target);
  const swipes = await swipesOnInLane(target);
  const offline = offlineRequested() ? await makeOffline(n) : null;
  return { lane: n, seeded: true, from: source, to: target, swipes, ...(offline ? { offline } : {}) };
}

async function swipesOnInLane(user: string) {
  const path = resolve(user, 'settings.json');
  const settings = JSON.parse(await readFile(path, 'utf-8'));
  const swipes = swipesOn(settings);
  await writeFile(path, JSON.stringify(settings, null, 4), 'utf-8');
  return swipes;
}

const offlineRequested = () => process.env[OFFLINE_ENV] === '1';
const OFFLINE_MARKER = 'offline-lane.json';
const OFFLINE_SERVER_ENV = { SILLYTAVERN_ENABLESERVERPLUGINS: 'false' };
const FIREWALL_PRELOAD = resolve(PROJECT_ROOT, 'scripts', 'debug', 'lib', 'laneFirewall.mjs');

async function makeOffline(n: number) {
  const lane = lanePaths(n);
  const user = resolve(lane.data, 'default-user');
  const settingsPath = resolve(user, 'settings.json');
  const secretsPath = resolve(user, 'secrets.json');
  const { next, rewired } = offlineSettings(JSON.parse(await readFile(settingsPath, 'utf-8')), lane.port);
  await writeFile(settingsPath, JSON.stringify(next, null, 4), 'utf-8');
  let removedKeys = 0;
  if (existsSync(secretsPath) && !existsSync(resolve(user, NO_MODEL_BACKUP))) {
    const raw = await readFile(secretsPath, 'utf-8');
    const stripped = stripModelSecrets(JSON.parse(raw));
    await writeFile(resolve(user, NO_MODEL_BACKUP), raw, 'utf-8');
    await writeFile(secretsPath, JSON.stringify(stripped.next, null, 4), 'utf-8');
    removedKeys = stripped.removed.length;
  }
  const problems = offlineProblems(JSON.parse(await readFile(settingsPath, 'utf-8')), lane.port);
  if (problems.length) throw new Error(`lane ${n}: the offline rewrite did not hold: ${problems.join('; ')}`);
  const record = { at: new Date().toISOString(), rewired, removedKeys };
  await writeFile(resolve(lane.root, OFFLINE_MARKER), JSON.stringify(record, null, 2), 'utf-8');
  return record;
}

async function start(n: number, headed: boolean, judgeLanes: number | null = null, allowLocal = false) {
  const lane = lanePaths(n);
  if (!existsSync(resolve(lane.data, 'default-user'))) throw new Error(`lane ${n} is not seeded: run \`st-lanes.mts seed ${n}\` first`);
  assertServedTree(ST_ROOT);
  assertLaneDir(resolve(lane.data, 'default-user'));
  await mkdir(lane.debug, { recursive: true });
  const held = await laneServer(n);
  if (held.heldBy) throw new Error(heldByMessage(n, lane.port, held.heldBy));
  const wasUp = held.up;
  const offline = existsSync(resolve(lane.root, OFFLINE_MARKER));
  const podLane = offline ? readLanePod(lane.root) : null;
  const replayLane = readLaneReplay(lane.root);
  const firewall = podLane ? { podPort: podLane.pod === null ? null : podLane.port, extraPorts: [...laneExtraPorts(podLane.pod, allowLocal), ...(replayLane ? [REPLAY_PORT] : [])] } : null;
  if (!wasUp && offline) {
    const problems = offlineProblems(JSON.parse(await readFile(resolve(lane.data, 'default-user', 'settings.json'), 'utf-8')), lane.port, firewall);
    if (problems.length) throw new Error(`lane ${n} is an offline lane but its settings.json no longer is (${problems.join('; ')}); re-seed it with ${OFFLINE_ENV}=1`);
  }
  if (!wasUp) {
    const log = await open(lane.log, 'a');
    const serverEnv = !offline ? {} : firewall ? firewalledServerEnv(FIREWALL_PRELOAD, lane.port, firewall.podPort, process.env, firewall.extraPorts) : OFFLINE_SERVER_ENV;
    const server = spawn(process.execPath, ['server.js', '--port', String(lane.port), '--dataRoot', lane.data, '--browserLaunchEnabled', 'false', '--listen', 'false'], {
      cwd: ST_ROOT, detached: true, stdio: ['ignore', log.fd, log.fd], windowsHide: true, env: { ...process.env, ...laneLogEnv(process.env), ...(judgeLanes ? judgeShareEnv(judgeLanes) : {}), ...serverEnv },
    });
    server.unref();
    await writeFile(lane.pid, String(server.pid ?? ''), 'utf-8');
    const deadline = Date.now() + 300000;
    while (!(await isUp(lane.port))) {
      if (Date.now() > deadline) throw new Error(`lane ${n}'s server did not answer on port ${lane.port} within 300 s (log: ${lane.log})`);
      await sleep(1000);
    }
    await log.close();
  }
  const session = await runNode(['scripts/debug/st-session.mts', 'start', ...(headed ? ['--headed'] : [])], laneEnv(n));
  if (session.code !== 0) throw new Error(`lane ${n}'s browser did not start: ${session.output.slice(-600)}`);
  const loaded = await pageLoadedCast(n);

  const judgeShare = judgeLanes ? (wasUp ? `not applied: the server was already up (stop lane ${n} first)` : judgeShareEnv(judgeLanes)) : null;
  return { lane: n, url: laneEnv(n).ST_URL, cdp: lane.cdp, debug: lane.debug, judgeShare, loaded };
}

async function pageLoadedCast(n: number) {
  const lane = lanePaths(n);
  const onDisk = existsSync(resolve(lane.data, 'default-user', 'characters')) ? (await readdir(resolve(lane.data, 'default-user', 'characters'))).filter((name) => name.endsWith('.png')).length : 0;
  if (!onDisk) return { characters: 0, reloads: 0 };
  for (let reloads = 0; reloads <= 3; reloads += 1) {
    const probe = await runNode(['scripts/debug/st-eval.mts', 'SillyTavern.getContext().characters.length'], laneEnv(n));
    const characters = Number(probe.output.match(/"value": (\d+)/)?.[1] ?? 0);
    if (characters > 0) return { characters, reloads };
    await sleep(5000);
    await runNode(['scripts/debug/st-session.mts', 'reload'], laneEnv(n));
  }
  throw new Error(`lane ${n}'s page lists no characters after 3 reloads while its data holds ${onDisk} card(s): the first page load ran before the server finished loading`);
}

async function killTree(pid: number) {
  if (process.platform === 'win32') await new Promise<void>((done) => execFile('taskkill.exe', ['/pid', String(pid), '/t', '/f'], () => done()));
  else { try { process.kill(-pid, 'SIGTERM'); } catch { try { process.kill(pid, 'SIGTERM'); } catch {} } }
}

async function stop(n: number) {
  const lane = lanePaths(n);
  await runNode(['scripts/debug/st-session.mts', 'stop'], laneEnv(n));
  const pid = Number(await readFile(lane.pid, 'utf-8').catch(() => ''));
  if (Number.isInteger(pid) && pid > 0) await killTree(pid);
  await rm(lane.pid, { force: true });
  const after = await laneServer(n);
  return { lane: n, stopped: true, serverUp: after.up, ...(after.heldBy ? { portHeldBy: after.heldBy } : {}) };
}

async function status() {
  const entries = existsSync(LANES_ROOT) ? (await readdir(LANES_ROOT)).filter((name) => /^\d+$/.test(name)).map(Number).sort((a, b) => a - b) : [];
  return Promise.all(entries.map(async (n) => {
    const lane = lanePaths(n);
    const pod = readLanePod(lane.root);
    const issue = lanePortIssue(n);
    const server = issue ? { up: false, heldBy: null } : await laneServer(n);
    return { lane: n, seeded: existsSync(resolve(lane.data, 'default-user')), serverUp: server.up, ...(server.heldBy ? { portHeldBy: server.heldBy } : {}), ...(issue ? { refused: issue } : {}), noModel: existsSync(resolve(lane.data, 'default-user', NO_MODEL_BACKUP)), replay: Boolean(readLaneReplay(lane.root)), pod: pod ? pod.pod : 0, podId: pod?.podId ?? null, browser: existsSync(resolve(lane.debug, 'session.json')), url: laneEnv(n).ST_URL };
  }));
}

type BatchResult = { item: string; lane: number; run: number; code: number; status: RowStatus; replay?: ReturnType<typeof replaySummary>; automated: string | null; cleanup: string | null; record: string | null; notRunnable: string | null; failures: string[]; log: string; ms: number; ramPauses?: RamPause[]; ramPausedMs?: number; bundle: RowBundle; evidence: { dir: string; complete: boolean; problems: string[]; warnings: string[]; attention: string[] } };

export type RowStatus = 'GREEN' | 'RED' | 'INCOMPLETE' | 'NOT-RUNNABLE';

export const rowStatus = (code: number, complete: boolean, notRunnable: string | null): RowStatus => (notRunnable ? 'NOT-RUNNABLE' : !complete ? 'INCOMPLETE' : code === 0 ? 'GREEN' : 'RED');

export function rowLane(n: number): RowLane {
  const lane = lanePaths(n);
  const pod = readLanePod(lane.root);
  return { n, root: lane.root, serverLog: lane.log, lanesRoot: LANES_ROOT, pod: pod ? pod.pod : undefined, noModel: existsSync(resolve(lane.data, 'default-user', NO_MODEL_BACKUP)) };
}

async function setModelAccess(n: number, on: boolean) {
  const lane = lanePaths(n);
  if ((await laneServer(n)).up) throw new Error(`lane ${n} is running: stop it first (st-lanes.mts stop ${n}), the server rewrites secrets.json and settings.json`);
  const user = resolve(lane.data, 'default-user');
  const secretsPath = resolve(user, 'secrets.json');
  const backupPath = resolve(user, NO_MODEL_BACKUP);
  const settingsPath = resolve(user, 'settings.json');
  if (!existsSync(settingsPath)) throw new Error(`lane ${n} is not seeded: ${settingsPath} is missing`);
  let removed: string[] = [];
  let restored = false;
  const alreadyNoModel = !on && existsSync(backupPath);
  if (!on) {
    if (!alreadyNoModel && existsSync(secretsPath)) {
      const raw = await readFile(secretsPath, 'utf-8');
      const stripped = stripModelSecrets(JSON.parse(raw));
      await writeFile(backupPath, raw, 'utf-8');
      await writeFile(secretsPath, JSON.stringify(stripped.next, null, 4), 'utf-8');
      removed = stripped.removed;
    }
  } else if (existsSync(backupPath)) {
    await cp(backupPath, secretsPath);
    await rm(backupPath, { force: true });
    restored = true;
  }
  const remote = await setRemoteAuthoring(user, settingsPath, on);
  const settings = withJudgeEnabled(JSON.parse(await readFile(settingsPath, 'utf-8')), on);
  await writeFile(settingsPath, JSON.stringify(settings, null, 4), 'utf-8');
  const readBack = JSON.parse(await readFile(settingsPath, 'utf-8'));
  const judge = judgeEnabledIn(readBack);
  if (judge !== on) throw new Error(`lane ${n}: judge.enabled reads ${judge} after writing ${on}`);
  const stillOn = remoteAuthoringOn(readBack);
  if (!on && stillOn.length) throw new Error(`lane ${n}: ${stillOn.join(', ')} still on after switching remote authoring off`);
  return { lane: n, model: on ? 'restored' : 'removed', ...(alreadyNoModel ? { alreadyNoModel } : {}), removedKeys: removed.length, secretsRestored: restored, judgeEnabled: judge, remoteAuthoring: remote };
}

async function setRemoteAuthoring(user: string, settingsPath: string, on: boolean) {
  const backupPath = resolve(user, NO_MODEL_SETTINGS_BACKUP);
  const current = JSON.parse(await readFile(settingsPath, 'utf-8'));
  if (!on) {
    const { next, backup } = withRemoteAuthoringOff(current);
    if (!existsSync(backupPath)) await writeFile(backupPath, JSON.stringify(backup, null, 2), 'utf-8');
    await writeFile(settingsPath, JSON.stringify(next, null, 4), 'utf-8');
    return { off: Object.keys(backup), backup: NO_MODEL_SETTINGS_BACKUP };
  }
  if (!existsSync(backupPath)) return { restored: false };
  const backup = JSON.parse(await readFile(backupPath, 'utf-8'));
  await writeFile(settingsPath, JSON.stringify(withRemoteAuthoringRestored(current, backup), null, 4), 'utf-8');
  await rm(backupPath, { force: true });
  return { restored: true, values: backup };
}

async function setLaneReplay(n: number, on: boolean) {
  const lane = lanePaths(n);
  if ((await laneServer(n)).up) throw new Error(`lane ${n} is running: stop it first (st-lanes.mts stop ${n}), the server rewrites settings.json`);
  const settingsPath = resolve(lane.data, 'default-user', 'settings.json');
  if (!existsSync(settingsPath)) throw new Error(`lane ${n} is not seeded: ${settingsPath} is missing`);
  const marker = resolve(lane.root, LANE_REPLAY_FILE);
  const current = readLaneReplay(lane.root);
  const settings = JSON.parse(await readFile(settingsPath, 'utf-8'));
  if (on) {
    if (current) return { lane: n, replay: 'already on', url: current.url };
    const { next, replay, changed } = replayProfiles(settings, n);
    if (!changed.length) throw new Error(`lane ${n} has no llama.cpp connection profile on a loopback URL to point at the replay backend`);
    await writeFile(settingsPath, JSON.stringify(next, null, 4), 'utf-8');
    const urls = replayUrlsIn(JSON.parse(await readFile(settingsPath, 'utf-8')));
    if (urls.some((url) => url !== replay.url)) throw new Error(`lane ${n}: llama.cpp profiles read ${urls.join(', ')} after writing ${replay.url}`);
    await writeFile(marker, JSON.stringify({ ...replay, at: new Date().toISOString() }, null, 2), 'utf-8');
    return { lane: n, replay: 'on', url: replay.url, changed };
  }
  if (!current) return { lane: n, replay: 'already off' };
  const { next, restored } = restoreProfiles(settings, current);
  await writeFile(settingsPath, JSON.stringify(next, null, 4), 'utf-8');
  await rm(marker, { force: true });
  return { lane: n, replay: 'off', restored };
}

let replayChild: ChildProcess | null = null;

async function ensureReplayBackend(plan: BatchReplayPlan): Promise<{ spawned: boolean; store: string; log: string | null }> {
  const store = replayStorePath(plan.store);
  const running = await replayStatus(DEFAULT_REPLAY_URL);
  if (running) {
    if (running.mode !== plan.mode || resolve(running.store) !== store) throw new Error(`batch refused: the replay backend on ${DEFAULT_REPLAY_URL} serves ${running.store} in ${running.mode} mode, this batch asked ${store} in ${plan.mode} mode; stop it first`);
    return { spawned: false, store, log: null };
  }
  await mkdir(resolve(LANES_ROOT, 'replay'), { recursive: true });
  const log = resolve(LANES_ROOT, 'replay', `serve-${new Date().toISOString().replace(/[:.]/g, '-')}.log`);
  const out = await open(log, 'a');
  childGuard ??= guardChildren(() => [...liveChildren], { watchParent: process.env.SO_DETACHED_RUN !== '1' });
  const child = spawn(process.execPath, ['scripts/debug/so-replay.mts', 'serve', '--store', store, '--mode', plan.mode, ...(plan.upstream ? ['--upstream', plan.upstream] : [])], { cwd: PROJECT_ROOT, stdio: ['ignore', out.fd, out.fd], windowsHide: true });
  replayChild = child;
  liveChildren.add(child);
  child.on('exit', () => { liveChildren.delete(child); });
  const deadline = Date.now() + 30_000;
  while (!(await replayStatus(DEFAULT_REPLAY_URL))) {
    if (child.exitCode !== null || Date.now() > deadline) throw new Error(`batch refused: the replay backend did not start (log: ${log})`);
    await sleep(500);
  }
  await out.close();
  return { spawned: true, store, log };
}

async function stopReplayBackend(): Promise<void> {
  const child = replayChild;
  replayChild = null;
  if (!child || child.exitCode !== null) return;
  const exited = new Promise<void>((done) => child.once('exit', () => done()));
  if (child.pid) await killTree(child.pid);
  await Promise.race([exited, sleep(5000)]);
}

async function listItems(spec: string, model: string | null): Promise<ListSelection> {
  const { file, names } = parseListSpec(spec);
  return selectList(loadBatchLists(PROJECT_ROOT, file), spec, names, model);
}

const printListPlan = (selection: ListSelection) => { for (const line of listPlanLines(selection)) console.log(line); };

const servedBundleSha = (): string | null => {
  try {
    const manifest = JSON.parse(readFileSync(resolve(SERVED_EXTENSION_DIR, 'dist', 'manifest.json'), 'utf-8'));
    return typeof manifest?.bundle?.sha256 === 'string' ? manifest.bundle.sha256 : null;
  } catch {
    return null;
  }
};

const replaySummary = (stats: SessionStats | null) => (stats ? { mode: stats.mode, store: stats.store, identity: stats.identity, row: stats.row, replayed: stats.replayed, static: stats.static, live: stats.live, recorded: stats.recorded, refused: stats.refused, misses: stats.misses } : null);

async function assignPod(n: number, pod: number | null, podId: string | null, fromLocal = false) {
  const lane = lanePaths(n);
  if ((await laneServer(n)).up) throw new Error(`lane ${n} is running: stop it first (st-lanes.mts stop ${n}), the server rewrites settings.json`);
  const settingsPath = resolve(lane.data, 'default-user', 'settings.json');
  if (!existsSync(settingsPath)) throw new Error(`lane ${n} is not seeded: ${settingsPath} is missing`);
  const port = podTunnelPort(pod);
  const extra = fromLocal ? [LOCAL_CONTROLLER_PORT] : [];
  const { next: profiled, changed } = retargetProfiles(JSON.parse(await readFile(settingsPath, 'utf-8')), port, extra);
  const { next, changed: echoes } = retargetPodUrls(profiled, port, extra);
  await writeFile(settingsPath, JSON.stringify(next, null, 4), 'utf-8');
  const ports = podPortsIn(JSON.parse(await readFile(settingsPath, 'utf-8')));
  if (ports.some((found) => found !== port)) throw new Error(`lane ${n}: pod-tunnel profiles read ${ports.join(', ')} after writing ${port}`);
  await writeFile(resolve(lane.root, LANE_POD_FILE), JSON.stringify({ pod, port, podId, at: new Date().toISOString() }, null, 2), 'utf-8');
  return { lane: n, pod: pod ?? 'cloud', port, podId, changed, echoes };
}

// v2.5 plan 01 G3/G4: `--wi-gating` reaches journeys only; a scenario that needs a mode switches it itself.
export function runRowName(stamp: string, script: string[]): string {
  const name = basename(script[0] ?? 'script').replace(/\.m?[tj]s$/, '');
  const verb = script[1] && !script[1].startsWith('-') ? `-${script[1].replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40)}` : '';
  return `${stamp}-${name}${verb}`;
}

export const isJourneyItem = (item: string) => /^(J|GS)\d+$/i.test(splitJourneyItem(item).id) || /^(QR|SP)$/i.test(splitJourneyItem(item).id);
export function journeyItemParts(item: string): string[] {
  const { id, args } = splitJourneyItem(item);
  const problems = journeyArmProblems(args.length ? args : undefined);
  if (problems.length) throw new Error(`batch item ${JSON.stringify(item)}: ${problems.join('; ')}`);
  return [id.toUpperCase(), ...args];
}
export const itemArgs = (item: string, strict: boolean, group: string | null, wiGating: string | null = null, model: string | null = null) => (isJourneyItem(item)
  ? ['scripts/debug/so-journey.mts', 'run', ...journeyItemParts(item), ...(strict ? ['--strict'] : []), ...(wiGating ? ['--wi-gating', wiGating] : []), ...(model ? ['--model', model] : [])]
  : ['scripts/debug/so-scenario.mts', 'run', item, '--sandbox', ...(group ? ['--group', group] : []), ...(model ? ['--model', model] : [])]);

export const BETWEEN_RUNS_SETTLE_MS = 10_000;
export const PRE_ROW_RELOAD_ATTEMPTS = 2;
export const betweenRunsArgs = (run: number, freshPage = false): string[] | null => (run > 1 || freshPage ? ['scripts/debug/st-session.mts', 'reload'] : null);

async function batch(lanes: number[], items: string[], repeat: number, strict: boolean, group: string | null, wiGating: string | null = null, model: string | null = null, freshPage = false, replay: BatchReplayPlan | null = null, bundleSource: string | null = null) {
  const frozen = bundleSource ? await freezeLanes(lanes, bundleSource) : null;
  const backend = replay ? await ensureReplayBackend(replay) : null;
  if (backend) console.log(`replay backend (${replay?.mode}) ${backend.spawned ? `started on ${backend.store} (log ${backend.log})` : `already serving ${backend.store}`}`);
  const build = replay ? servedBundleSha() : null;
  try {
    return await batchRows(lanes, items, repeat, strict, group, wiGating, model, freshPage, replay, build, frozen);
  } finally {
    if (backend?.spawned) await stopReplayBackend();
  }
}

async function batchRows(lanes: number[], items: string[], repeat: number, strict: boolean, group: string | null, wiGating: string | null, model: string | null, freshPage: boolean, replay: BatchReplayPlan | null, build: string | null, frozen: Record<number, LaneBundle> | null = null) {
  const queue = [...items];
  const results: BatchResult[] = [];
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await Promise.all(lanes.map(async (n) => {
    const dir = resolve(lanePaths(n).debug, 'batch', stamp);
    await mkdir(dir, { recursive: true });
    let firstRow = true;
    for (let item = queue.shift(); item; item = queue.shift()) {
      for (let run = 1; run <= repeat; run += 1) {
        const rowDir = resolve(dir, rowDirName(item, run));
        await mkdir(rowDir, { recursive: true });
        const log = resolve(rowDir, ROW_FILES.runner);
        const reloadArgs = betweenRunsArgs(run, freshPage || (Boolean(frozen) && firstRow));
        firstRow = false;
        const reloads: Array<{ code: number; output: string }> = [];
        for (let attempt = 1; reloadArgs && attempt <= PRE_ROW_RELOAD_ATTEMPTS; attempt += 1) {
          const reload = await runNode(reloadArgs, laneEnv(n), { logPath: resolve(rowDir, attempt === 1 ? 'reload.log' : `reload-${attempt}.log`) });
          reloads.push(reload);
          console.log(`lane ${n} ${item} run ${run}: page reloaded before the run (${run > 1 ? 'rule 11, clears the judge cache' : freshPage ? '--fresh-page: no dialog, generation or page state from the row before' : '--bundle: the page loads the frozen bundle'}): code ${reload.code}${attempt > 1 ? ` (attempt ${attempt})` : ''}`);
          await sleep(BETWEEN_RUNS_SETTLE_MS);
          if (reload.code === 0) break;
        }
        const reloadFailed = reloadProblem(reloads);
        const ram = await waitForFreeRam(ramGateBytes(process.env), { freemem, sleep, log: (line) => console.log(line), now: Date.now }, `lane ${n} ${item} run ${run}`);
        const serverOffset = fileSize(lanePaths(n).log);
        const target = replay ? { url: DEFAULT_REPLAY_URL, session: laneSession(n) } : null;
        if (target) await beginSession(target, `${item}#${run}`, build);
        const bundleStart = await pageBundleSha(n);
        const began = Date.now();
        const { code, output } = await runNode(itemArgs(item, strict, group, wiGating, model), { ...laneEnv(n), [ROW_DIR_ENV]: rowDir, ...(target ? replayEnv(target) : {}) }, { logPath: log });
        const ended = Date.now();
        const notRunnable = output.match(/^not-runnable: (.*)$/m)?.[1]?.trim() ?? null;
        const paths = recordPathsIn(output);
        const evidence = collectRowEvidence({ rowDir, lane: rowLane(n), start: began, end: ended, serverOffset, recordPath: paths.record, failurePath: paths.failure, notRunnable, expect: { record: true, page: true } });
        const bundle: RowBundle = { frozen: frozen?.[n]?.sha256 ?? null, start: bundleStart, end: await pageBundleSha(n) };
        const bundleProblems = rowBundleProblems(bundle);
        if (bundleProblems.length && !notRunnable) { evidence.problems.push(...bundleProblems); evidence.complete = false; }
        if (reloadFailed && !notRunnable) { evidence.problems.unshift(reloadFailed); evidence.complete = false; }
        const replayStats = target ? await endSession(target).catch(() => null) : null;
        const replayVerdict = replay ? replayRowVerdict(replayStats, replay.mode) : null;
        if (replay) await writeFile(resolve(rowDir, 'replay.json'), JSON.stringify(replayStats ?? { error: 'stats unreadable' }, null, 2), 'utf-8');
        if (replayVerdict && !notRunnable && replayVerdict.problems.length) { evidence.problems.push(...replayVerdict.problems); evidence.complete = false; }
        const result: BatchResult = {
          item, lane: n, run, code, log, ms: ended - began, bundle, ...(ram.pauses.length ? { ramPauses: ram.pauses, ramPausedMs: ram.pausedMs } : {}), ...(replay ? { replay: replaySummary(replayStats) } : {}),
          status: rowStatus(code, evidence.complete, notRunnable),
          evidence: { dir: rowDir, complete: evidence.complete, problems: evidence.problems, warnings: evidence.warnings, attention: evidence.attention },
          automated: output.match(/^automated: .*$/m)?.[0] ?? null,
          cleanup: output.match(/^cleanup: .*$/m)?.[0] ?? null,
          record: evidence.copied.record ? resolve(rowDir, ROW_FILES.record) : paths.record,
          notRunnable,
          failures: rowFailuresIn(output, isJourneyItem(item)),
        };
        results.push(result);
        console.log(`lane ${n} ${item} run ${run}: ${result.status} code ${code}${result.automated ? ` · ${result.automated}` : ''}${result.notRunnable ? ` · NOT RUNNABLE: ${result.notRunnable}` : ''} (${Math.round(result.ms / 1000)} s)`);
        if (replayVerdict) console.log(`  ${replayVerdict.line}`);
        for (const problem of evidence.problems) console.log(`  INCOMPLETE: ${problem}`);
        for (const note of evidence.attention) console.log(`  ATTENTION: ${note}`);
      }
    }
  }));
  const summary = resolve(LANES_ROOT, `batch-${stamp}.json`);
  const incomplete = results.filter((result) => result.status === 'INCOMPLETE').map((result) => `${result.item} run ${result.run} (lane ${result.lane})`);
  const replayTotals = replay ? results.reduce((sum, row) => ({ replayed: sum.replayed + (row.replay?.replayed ?? 0), static: sum.static + (row.replay?.static ?? 0), live: sum.live + (row.replay?.live ?? 0), recorded: sum.recorded + (row.replay?.recorded ?? 0), refused: sum.refused + (row.replay?.refused ?? 0) }), { replayed: 0, static: 0, live: 0, recorded: 0, refused: 0 }) : null;
  await writeFile(summary, JSON.stringify({ lanes, items, repeat, strict, model, ...(frozen ? { bundle: Object.values(frozen).map((record) => ({ sha256: record.sha256, source: record.source })) } : {}), ...(replay ? { replay: { ...replay, totals: replayTotals } } : {}), incomplete, results }, null, 2), 'utf-8');
  for (const n of lanes) await writeFile(resolve(lanePaths(n).debug, 'batch', stamp, 'batch.json'), JSON.stringify({ lanes, items, repeat, strict, incomplete, results: results.filter((result) => result.lane === n) }, null, 2), 'utf-8').catch(() => undefined);
  return { summary, green: results.filter((result) => result.status === 'GREEN').length, runs: results.length, incomplete, ...(replayTotals ? { replay: replayTotals } : {}) };
}

const bundleSource = (source: string | null) => (!source || source === 'staged' ? SERVED_EXTENSION_DIR : resolve(source));

const pidAlive = (pid: number | null | undefined) => {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
};

const routeReady = (n: number): { pid: number; sha256: string } | null => {
  try { return JSON.parse(readFileSync(resolve(lanePaths(n).root, BUNDLE_ROUTE_READY), 'utf-8')); } catch { return null; }
};

async function stopBundleRoute(n: number) {
  const record = readLaneBundle(lanePaths(n).root);
  if (record?.pid && pidAlive(record.pid)) await killTree(record.pid);
  await rm(resolve(lanePaths(n).root, BUNDLE_ROUTE_READY), { force: true });
}

async function pageBundleSha(n: number): Promise<string | null> {
  const { output } = await runNode(['scripts/debug/so-bundle-route.mts', 'served'], laneEnv(n));
  const line = output.split(/\r?\n/).reverse().find((row) => row.trim().startsWith('{'));
  try { return line ? JSON.parse(line).sha256 ?? null : null; } catch { return null; }
}

async function freezeLane(n: number, source: string): Promise<LaneBundle> {
  const lane = lanePaths(n);
  if (!(await laneServer(n)).up || !existsSync(resolve(lane.debug, 'session.json'))) throw new Error(`lane ${n} is not running with its browser: start it first (the frozen bundle is a route in that browser)`);
  await stopBundleRoute(n);
  const record = copyBundle({ source, laneRoot: lane.root });
  writeLaneBundle(lane.root, record);
  const fd = await open(resolve(lane.root, 'bundle-route.out'), 'a');
  const child = spawn(process.execPath, ['scripts/debug/so-bundle-route.mts', 'route', lane.root], { cwd: PROJECT_ROOT, env: { ...process.env, ...laneEnv(n) }, detached: true, stdio: ['ignore', fd.fd, fd.fd], windowsHide: true });
  child.unref();
  await fd.close();
  const pinned = { ...record, pid: child.pid ?? null };
  writeLaneBundle(lane.root, pinned);
  for (let waited = 0; waited < 60_000; waited += 500) {
    const ready = routeReady(n);
    if (ready?.pid === child.pid && ready.sha256 === record.sha256) return pinned;
    if (!pidAlive(child.pid)) break;
    await sleep(500);
  }
  if (child.pid) await killTree(child.pid);
  throw new Error(`lane ${n}: the bundle route did not come up (see ${resolve(lane.root, 'bundle-route.out')})`);
}

async function freezeLanes(lanes: number[], source: string): Promise<Record<number, LaneBundle>> {
  const out: Record<number, LaneBundle> = {};
  for (const n of lanes) {
    out[n] = await freezeLane(n, bundleSource(source));
    console.log(`lane ${n}: bundle ${out[n].sha256.slice(0, 8)} frozen from ${out[n].source} (${out[n].kind}), route pid ${out[n].pid}`);
  }
  return out;
}

async function laneBundleCommand(lanes: number[], mode: string, from: string | null) {
  const out: unknown[] = [];
  for (const n of lanes) {
    if (mode === 'freeze') out.push({ lane: n, ...(await freezeLane(n, bundleSource(from))), next: `reload the lane page: st-lanes.mts run ${n} -- scripts/debug/st-session.mts reload` });
    else if (mode === 'off') {
      await stopBundleRoute(n);
      await rm(resolve(lanePaths(n).root, LANE_BUNDLE_FILE), { force: true });
      await rm(resolve(lanePaths(n).root, 'bundle'), { recursive: true, force: true });
      out.push({ lane: n, frozen: false, next: `reload the lane page to load the staged bundle: st-lanes.mts run ${n} -- scripts/debug/st-session.mts reload` });
    } else {
      const record = readLaneBundle(lanePaths(n).root);
      const up = (await laneServer(n)).up;
      out.push({ lane: n, frozen: record, routing: Boolean(record?.pid && pidAlive(record.pid) && routeReady(n)?.pid === record.pid), page: up ? await pageBundleSha(n) : null, staged: servedBundleSha() });
    }
  }
  return out;
}

export function runEvidenceRequired(script: string[], flags: string[]): boolean {
  return flags.includes('--evidence') || isIntegrationPlay(script) || isB1ModelRun(script);
}

export const SERVED_EXTENSION_DIR = resolve(ST_ROOT, 'public', 'scripts', 'extensions', 'third-party', 'story-orchestrator');

export const lanePreflight = (extensionDir: string = SERVED_EXTENSION_DIR): string | null => {
  const path = resolve(extensionDir, 'dist', 'manifest.json');
  try {
    return diskBuildIssue(existsSync(path) ? JSON.parse(readFileSync(path, 'utf-8')) : null);
  } catch {
    return diskBuildIssue(null);
  }
};

export const batchExitCode = (out: { green: number; runs: number }): number => (out.runs > 0 && out.green === out.runs ? 0 : 1);

export const DEFAULT_MAX_LLM_LANES = 2;

export const isIntegrationPlay = (script: string[]) => /so-integration\.mts$/.test(script[0] ?? '') && script[1] === 'play';

export const B1_OFFLINE_COMMANDS = new Set(['score', 'score-m1', 'score-m2', '--help']);

export const isB1ModelRun = (script: string[]) => /so-b1-[a-z-]+\.mts$/.test(script[0] ?? '') && !B1_OFFLINE_COMMANDS.has(script[1] ?? '');

export function laneLoadProblem(lanes: Array<{ lane: number; serverUp: boolean; noModel?: boolean; pod?: number | null }>, max: number = DEFAULT_MAX_LLM_LANES): string | null {
  return podLoadProblem(lanes, max);
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === '--help') { console.log(USAGE); return; }
  let out: unknown;
  if (command === 'seed') out = await Promise.all(laneNumbers(rest).map((n) => seed(n, rest.includes('--fresh'))));
  else if (command === 'start') {
    const judgeLanes = Number(argValue('--judge-lanes', '0')) || null;
    out = await Promise.all(laneNumbers(rest.filter((arg, index) => rest[index - 1] !== '--judge-lanes')).map((n) => start(n, rest.includes('--headed'), judgeLanes, rest.includes('--allow-local'))));
  }
  else if (command === 'stop') out = await Promise.all(laneNumbers(rest).map(stop));
  else if (command === 'status') out = await status();
  else if (command === 'bundle') {
    const mode = rest.find((arg) => arg === 'freeze' || arg === 'off' || arg === 'status');
    if (!mode) { console.log(USAGE); process.exitCode = 2; return; }
    out = await laneBundleCommand(laneNumbers(rest.filter((arg, index) => rest[index - 1] !== '--from')), mode, argValue('--from'));
  }
  else if (command === 'replay') {
    const mode = rest.find((arg) => arg === 'on' || arg === 'off');
    if (!mode) { console.log(USAGE); process.exitCode = 2; return; }
    out = await Promise.all(laneNumbers(rest).map((n) => setLaneReplay(n, mode === 'on')));
  }
  else if (command === 'no-model') out = await Promise.all(laneNumbers(rest).map((n) => setModelAccess(n, false)));
  else if (command === 'restore-model') out = await Promise.all(laneNumbers(rest).map((n) => setModelAccess(n, true)));
  else if (command === 'pod') {
    const [n] = laneNumbers(rest.slice(0, 1));
    const pod = parsePodArg(rest[1]);
    if (!n || pod === undefined) { console.log(USAGE); process.exitCode = 2; return; }
    out = await assignPod(n, pod, argValue('--pod-id'), rest.includes('--from-local'));
  }
  else if (command === 'env') {
    const [n] = laneNumbers(rest);
    out = Object.entries(laneEnv(n)).map(([key, value]) => `${key}=${value}`).join(' ');
  } else if (command === 'run') {
    const [n] = laneNumbers(rest.slice(0, 1));
    const at = rest.indexOf('--');
    const script = rest.slice(at + 1);
    const load = (isIntegrationPlay(script) || isB1ModelRun(script)) && !rest.slice(0, at).includes('--allow-load') ? laneLoadProblem(await status(), Number(process.env.SO_MAX_LLM_LANES ?? DEFAULT_MAX_LLM_LANES)) : null;
    if (load) throw new Error(`run refused: ${load}`);
    const own = rest.slice(0, at);
    const bundleAt = own.indexOf('--bundle');
    const recorded = readLaneBundle(lanePaths(n).root);
    const frozen = bundleAt >= 0 ? (await freezeLanes([n], own[bundleAt + 1] ?? 'staged'))[n] : liveLaneBundle(recorded, routeReady(n), pidAlive);
    if (bundleAt < 0 && recorded && !frozen) console.log(`bundle: lane ${n} record ${recorded.sha256.slice(0, 8)} has no live route (the lane browser restarted): not frozen, the page loads the staged bundle`);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const rowDir = resolve(lanePaths(n).debug, 'runs', runRowName(stamp, script));
    await mkdir(rowDir, { recursive: true });
    const serverOffset = fileSize(lanePaths(n).log);
    const bundleStart = await pageBundleSha(n);
    const began = Date.now();
    const { code, output } = await runNode(script, { ...laneEnv(n), [ROW_DIR_ENV]: rowDir }, { echo: true, logPath: resolve(rowDir, ROW_FILES.runner) });
    const required = runEvidenceRequired(script, rest.slice(0, at));
    const evidence = collectRowEvidence({ rowDir, lane: rowLane(n), start: began, end: Date.now(), serverOffset, recordPath: null, notRunnable: output.match(/^not-runnable: (.*)$/m)?.[1]?.trim() ?? null, expect: { record: false, page: required } });
    const bundle: RowBundle = { frozen: frozen?.sha256 ?? null, start: bundleStart, end: await pageBundleSha(n) };
    const bundleProblems = rowBundleProblems(bundle);
    await writeFile(resolve(rowDir, 'bundle.json'), JSON.stringify({ ...bundle, problems: bundleProblems }, null, 2), 'utf-8');
    if (bundleProblems.length) { evidence.problems.push(...bundleProblems); evidence.complete = false; }
    console.log(`bundle: ${String(bundle.start).slice(0, 8)}${frozen ? ' (frozen)' : ''}${bundleProblems.length ? ` INCOMPLETE: ${bundleProblems.join('; ')}` : ''}`);
    console.log(`evidence: ${rowDir}${evidence.complete ? '' : ` (${required ? 'INCOMPLETE' : 'gaps'}: ${evidence.problems.join('; ')})`}`);
    for (const note of evidence.attention) console.log(`ATTENTION: ${note}`);
    process.exitCode = code !== 0 ? code : (required && !evidence.complete) || bundleProblems.length ? 3 : 0;
    return;
  } else if (command === 'batch') {
    const lanes = refuseReservedLanes(String(argValue('--lanes', '1')).split(',').map(Number).filter(Boolean));
    const flags = new Set(['--lanes', '--repeat', '--group', '--wi-gating', '--model', '--replay', '--record', '--upstream', '--list', '--bundle']);
    const named = rest.filter((arg, index) => !arg.startsWith('--') && !flags.has(rest[index - 1] ?? ''));
    const lanesNow = await status();
    const replay = batchReplayPlan({ replay: argValue('--replay'), record: argValue('--record'), liveMisses: rest.includes('--live-misses'), model: argValue('--model'), upstream: argValue('--upstream') },
      lanes.map((n) => { const entry = lanesNow.find((row) => row.lane === n); return { lane: n, replay: Boolean(entry?.replay), noModel: Boolean(entry?.noModel) }; }));
    const listed = argValue('--list') ? await listItems(argValue('--list') as string, replay?.model ?? argValue('--model')) : null;
    const items = [...named, ...(listed?.items ?? [])];
    if (listed) printListPlan(listed);
    if (!items.length) throw new Error('batch: no item to run');
    for (const item of items) if (isJourneyItem(item)) journeyItemParts(item);
    const refused = lanePreflight();
    if (refused) throw new Error(`batch refused: ${refused}`);
    const counted = lanesNow.map((entry) => (replay && !replay.usesModel && entry.replay ? { ...entry, noModel: true } : entry));
    const load = rest.includes('--allow-load') ? null : laneLoadProblem(counted, Number(process.env.SO_MAX_LLM_LANES ?? DEFAULT_MAX_LLM_LANES));
    if (load) throw new Error(`batch refused: ${load}`);
    const model = replay?.model ?? argValue('--model');
    if (model) parseModelFilter(model);
    const result = await batch(lanes, items, Number(argValue('--repeat', '1')), rest.includes('--strict'), argValue('--group'), argValue('--wi-gating'), model, rest.includes('--fresh-page'), replay, argValue('--bundle'));
    process.exitCode = batchExitCode(result);
    out = result;
  } else { console.log(USAGE); process.exitCode = 2; return; }
  console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 2));
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('st-lanes.mts')) {
  main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
}
