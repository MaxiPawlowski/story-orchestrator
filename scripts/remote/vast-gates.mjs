#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, createReadStream } from "node:fs";
import { constants, homedir, setPriority, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GATE_DEPS, gateSteps } from "../release/gates.mjs";

export const BOX_SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "vast-gates-box.sh");
export const BOX_SCRIPT_PATH = "/root/gates/bin/vast-gates-box.sh";
export const TARGET_FILE = ".vast-target";
export const EXIT_MARKER = "SO_VAST_GATES_EXIT=";
export const DEFAULT_KEY = join(homedir(), ".ssh", "id_ed25519_vast");
export const LOCAL_STEPS = ["test:debug", "test:plugin"];

const USAGE = `node scripts/remote/vast-gates.mjs [--worktree <path>] [--target user@host:port] [--key <file>] [--remote-only] [-- <gates args>]
node scripts/remote/vast-gates.mjs --attach <run id> | --status | --setup
  Runs npm run gates on the rented Vast box (CPU only, under nice + taskset; GPUs untouched) for the exact
  working tree of --worktree (default: the checkout holding the current directory): HEAD plus uncommitted and
  untracked files, as one snapshot commit (git's own normalisation, a temporary index; your index and refs stay
  as they are) sent as a thin git bundle. The box checks it out with core.autocrlf=true, like this checkout.
  Streams the log, keeps a copy in .build/vast-gates-<id>.log, prints the final gates: line, exits with gates' code.
  A dropped ssh does not stop the run: --attach <id> follows it again.
  ${LOCAL_STEPS.join(", ")} (Windows-path tests; a timing race that fails on Linux) run here at the same time, after
  their deps, below normal priority, and the box skips them; red when either side is red. --remote-only runs every step on the box.
  Target: --target, else SO_VAST_TARGET, else ${TARGET_FILE} (one line user@host:port, gitignored) in the worktree
  or the main checkout. Key: --key, else SO_VAST_KEY, else ~/.ssh/id_ed25519_vast.
  Box side, slots and limits: scripts/remote/vast-gates-box.sh; runbook docs/plans/v3.0/vast-runbook.md §Remote gates.`;

export function parseArgs(argv) {
  const sep = argv.indexOf("--");
  const own = sep >= 0 ? argv.slice(0, sep) : argv;
  const gates = sep >= 0 ? argv.slice(sep + 1) : [];
  const value = (flag) => {
    const index = own.indexOf(flag);
    return index >= 0 ? own[index + 1] : undefined;
  };
  return {
    help: own.includes("--help"),
    status: own.includes("--status"),
    setup: own.includes("--setup"),
    attach: value("--attach"),
    worktree: value("--worktree"),
    target: value("--target"),
    key: value("--key"),
    remoteOnly: own.includes("--remote-only"),
    gates,
  };
}

export function parseTarget(text) {
  const match = /^\s*([^@\s]+)@([^:\s]+):(\d+)\s*$/.exec(String(text ?? ""));
  return match ? { user: match[1], host: match[2], port: Number(match[3]) } : null;
}

export function sshArgs(target, key, command) {
  return ["-i", key, "-p", String(target.port), "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", "ServerAliveInterval=30",
    "-o", "StrictHostKeyChecking=accept-new", `${target.user}@${target.host}`, command];
}

export const knownCommits = (boxRefs, localHas) => [...new Set(String(boxRefs).split(/\s+/).filter((sha) => /^[0-9a-f]{40}$/.test(sha)))].filter(localHas);

export function exitFromLog(text) {
  const match = new RegExp(`^${EXIT_MARKER}(\\d+)\\s*$`, "m").exec(text);
  return match ? Number(match[1]) : null;
}

export const finalLines = (text) => {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => /^gates: (all green|RED)/.test(line));
  return start < 0 ? [] : lines.slice(start).filter((line) => line && !line.startsWith(EXIT_MARKER));
};

export function splitSteps(gatesArgs, remoteOnly = false) {
  const { steps } = gateSteps(gatesArgs);
  const local = remoteOnly ? [] : LOCAL_STEPS.filter((step) => steps.includes(step));
  const localChain = [...new Set(local.flatMap((step) => [...GATE_DEPS[step], step]))];
  return { local: localChain, remote: local.length ? [...gatesArgs, `--skip=${local.join(",")}`] : gatesArgs };
}

export const runId = (now = new Date(), rand = Math.random()) => `${now.toISOString().replace(/[-:]/g, "").replace(/\..*/, "")}-${rand.toString(36).slice(2, 8)}`;

const git = (cwd, args, options = {}) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 30, ...options }).trim();

function resolveTarget(opts, worktree) {
  const fromFile = (dir) => (existsSync(join(dir, TARGET_FILE)) ? readFileSync(join(dir, TARGET_FILE), "utf8") : undefined);
  const main = dirname(resolve(worktree, git(worktree, ["rev-parse", "--git-common-dir"])));
  const text = opts.target ?? process.env.SO_VAST_TARGET ?? fromFile(worktree) ?? fromFile(main);
  const target = parseTarget(text);
  if (!target) throw new Error(`no Vast target: pass --target user@host:port, set SO_VAST_TARGET, or write ${TARGET_FILE} (got ${JSON.stringify(text ?? null)})`);
  return target;
}

function ssh(target, key, command, { input, inputFile, capture = false, onData } = {}) {
  return new Promise((done, fail) => {
    const child = spawn("ssh", sshArgs(target, key, command), { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => {
      if (capture) out += chunk;
      onData?.(chunk);
    });
    child.stderr.on("data", (chunk) => {
      err += chunk;
      if (!capture) process.stderr.write(chunk);
    });
    child.on("error", fail);
    child.on("close", (code) => done({ code: code ?? 255, out, err }));
    if (inputFile) createReadStream(inputFile).pipe(child.stdin);
    else child.stdin.end(input ?? "");
  });
}

export function snapshotCommit(worktree, env = process.env) {
  const scratch = mkdtempSync(join(tmpdir(), "so-vast-index-"));
  try {
    const indexEnv = { ...env, GIT_INDEX_FILE: join(scratch, "index") };
    git(worktree, ["read-tree", "HEAD"], { env: indexEnv });
    git(worktree, ["add", "-A"], { env: indexEnv, stdio: ["ignore", "pipe", "ignore"] });
    const tree = git(worktree, ["write-tree"], { env: indexEnv });
    const head = git(worktree, ["rev-parse", "HEAD"]);
    const date = git(worktree, ["log", "-1", "--format=%cI", "HEAD"]);
    const stamp = { GIT_AUTHOR_NAME: "vast-gates", GIT_AUTHOR_EMAIL: "vast-gates@localhost", GIT_COMMITTER_NAME: "vast-gates", GIT_COMMITTER_EMAIL: "vast-gates@localhost", GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
    const sha = git(worktree, ["commit-tree", tree, "-p", head, "-m", `vast-gates snapshot of ${head.slice(0, 9)}`], { env: { ...env, ...stamp } });
    return { sha, head, dirty: git(worktree, ["rev-parse", `${head}^{tree}`]) !== tree };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function bundleFor(worktree, id, sha, negatives) {
  const ref = `refs/so-gates/${id}`;
  const file = join(mkdtempSync(join(tmpdir(), "so-vast-bundle-")), "tree.bundle");
  git(worktree, ["update-ref", ref, sha]);
  try {
    execFileSync("git", ["bundle", "create", file, ref, ...negatives.map((neg) => `^${neg}`)], { cwd: worktree, stdio: ["ignore", "ignore", "pipe"] });
  } finally {
    git(worktree, ["update-ref", "-d", ref]);
  }
  return file;
}

async function follow(target, key, command, logFile) {
  mkdirSync(dirname(logFile), { recursive: true });
  const log = createWriteStream(logFile);
  let text = "";
  const result = await ssh(target, key, command, {
    onData: (chunk) => {
      text += chunk;
      log.write(chunk);
      const shown = chunk.toString().split(/(?<=\n)/).filter((line) => !line.startsWith(EXIT_MARKER)).join("");
      process.stdout.write(shown);
    },
  });
  await new Promise((done) => log.end(done));
  return { ...result, text };
}

async function runLocal(worktree, steps, logFile) {
  if (!steps.length) return { code: 0, lines: [] };
  mkdirSync(dirname(logFile), { recursive: true });
  const log = createWriteStream(logFile);
  const lines = [];
  let code = 0;
  for (const step of steps) {
    const started = Date.now();
    code = await new Promise((done) => {
      const child = spawn("npm", ["run", step], { cwd: worktree, stdio: ["ignore", "pipe", "pipe"], shell: process.platform === "win32", env: { ...process.env, SO_BUILD_TYPECHECK: process.env.SO_BUILD_TYPECHECK ?? "0" } });
      try {
        setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL);
      } catch {
        void 0;
      }
      child.stdout.pipe(log, { end: false });
      child.stderr.pipe(log, { end: false });
      child.on("error", () => done(1));
      child.on("close", (exit) => done(exit ?? 1));
    });
    lines.push(`  ${code === 0 ? "ok  " : "FAIL"} ${step} (here, ${((Date.now() - started) / 1000).toFixed(1)}s)`);
    if (code !== 0) break;
  }
  await new Promise((done) => log.end(done));
  return { code, lines };
}

function report(id, text, logFile) {
  const code = exitFromLog(text);
  console.log(`\n=== vast-gates: run ${id}, box log /root/gates/runs/${id}/log, local copy ${logFile} ===`);
  for (const line of finalLines(text)) console.log(line);
  if (code === null) {
    console.error(`vast-gates: the connection ended before the run did; it keeps running on the box. Follow it: node scripts/remote/vast-gates.mjs --attach ${id}`);
    return 255;
  }
  return code;
}

async function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  const worktree = git(resolve(opts.worktree ?? process.cwd()), ["rev-parse", "--show-toplevel"]);
  const target = resolveTarget(opts, worktree);
  const key = opts.key ?? process.env.SO_VAST_KEY ?? DEFAULT_KEY;
  const install = await ssh(target, key, `mkdir -p /root/gates/bin && cat > ${BOX_SCRIPT_PATH} && chmod 755 ${BOX_SCRIPT_PATH}`, { input: readFileSync(BOX_SCRIPT), capture: true });
  if (install.code !== 0) throw new Error(`could not reach the box (${target.user}@${target.host}:${target.port}): ${install.err.trim()}`);
  if (opts.setup) {
    const stCommit = existsSync(join(worktree, ".st-root")) ? git(readFileSync(join(worktree, ".st-root"), "utf8").trim(), ["rev-parse", "HEAD"]) : "";
    return (await ssh(target, key, `GATES_ST_COMMIT=${stCommit} bash ${BOX_SCRIPT_PATH} setup`, { onData: (chunk) => process.stdout.write(chunk) })).code;
  }
  if (opts.status) return (await ssh(target, key, `bash ${BOX_SCRIPT_PATH} status`, { onData: (chunk) => process.stdout.write(chunk) })).code;
  if (opts.attach) {
    const logFile = join(worktree, ".build", `vast-gates-${opts.attach}.log`);
    const { text } = await follow(target, key, `bash ${BOX_SCRIPT_PATH} attach ${opts.attach}`, logFile);
    return report(opts.attach, text, logFile);
  }
  const id = runId();
  const { sha, head, dirty } = snapshotCommit(worktree);
  const refs = await ssh(target, key, `bash ${BOX_SCRIPT_PATH} refs; git -C /root/gates/repo cat-file -e ${sha}^{commit} 2>/dev/null && echo HAVE-SNAPSHOT`, { capture: true });
  if (refs.code !== 0 && !refs.out) throw new Error(`box refs failed: ${refs.err.trim()}`);
  console.log(`vast-gates: run ${id}: ${head.slice(0, 9)}${dirty ? " + uncommitted/untracked changes" : " (clean)"} as ${sha.slice(0, 9)} from ${worktree}`);
  if (!refs.out.includes("HAVE-SNAPSHOT")) {
    const localHas = (commit) => {
      try {
        execFileSync("git", ["cat-file", "-e", `${commit}^{commit}`], { cwd: worktree, stdio: "ignore" });
        return true;
      } catch {
        return false;
      }
    };
    const file = bundleFor(worktree, id, sha, knownCommits(refs.out, localHas));
    try {
      const sent = await ssh(target, key, `bash ${BOX_SCRIPT_PATH} receive ${id}`, { inputFile: file, capture: true });
      if (sent.code !== 0) throw new Error(`bundle upload failed: ${sent.err.trim()}`);
    } finally {
      rmSync(dirname(file), { recursive: true, force: true });
    }
  }
  const split = splitSteps(opts.gates, opts.remoteOnly);
  const quoted = split.remote.map((arg) => `'${arg.replace(/'/g, "'\''")}'`).join(" ");
  const logFile = join(worktree, ".build", `vast-gates-${id}.log`);
  const localLog = join(worktree, ".build", `vast-gates-${id}-local.log`);
  if (split.local.length) console.log(`vast-gates: ${split.local.join(" -> ")} run here at the same time, log ${localLog}`);
  const [{ text }, local] = await Promise.all([
    follow(target, key, `bash ${BOX_SCRIPT_PATH} run ${id} ${sha} ${quoted}`, logFile),
    runLocal(worktree, split.local, localLog),
  ]);
  const remoteCode = report(id, text, logFile);
  if (!split.local.length) return remoteCode;
  console.log(`vast-gates: here ${local.code === 0 ? "green" : `RED (log ${localLog})`}`);
  for (const line of local.lines) console.log(line);
  return remoteCode || local.code;
}

const invoked = process.argv[1] ? process.argv[1].replace(/\\/g, "/").toLowerCase() : "";
if (fileURLToPath(import.meta.url).replace(/\\/g, "/").toLowerCase() === invoked) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
    console.error(`vast-gates: ${error.message}`);
    process.exitCode = 2;
  });
}
