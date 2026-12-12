#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const AFFECTED_PATH = resolve(root, ".build", "affected.json");

export const TESTS_WHOLE = [/^package(-lock)?\.json$/, /^jest\.config\.cjs$/, /^tsconfig[\w.]*\.json$/, /^test\/support\//, /^scripts\/jest-findings-reporter\.cjs$/, /^scripts\/release\/affected\.mjs$/, /^babel\.config/];

export const STORIES_WHOLE = [/^package(-lock)?\.json$/, /^\.storybook\//, /^tsconfig\.json$/, /\.css$/, /^postcss\.config/, /^tailwind\.config/, /^scripts\/release\/(affected|storybookGate|storybookCi)\.mjs$/, /^babel\.config/];

export const SCANNER = /readdirSync|globSync|readdir\(|readDirectory|createProgram\(/;

const git = (args) => {
  const run = spawnSync("git", args, { cwd: root, encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${run.stderr}`);
  return run.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
};

export function changedSince(base = "master") {
  const mergeBase = git(["merge-base", "HEAD", base])[0];
  const files = [...new Set([...git(["diff", "--name-only", mergeBase]), ...git(["ls-files", "--others", "--exclude-standard"])])].sort();
  return { mergeBase, files };
}

const toPosix = (path) => path.replace(/\\/g, "/");
const relative = (path) => toPosix(path).replace(`${toPosix(root)}/`, "");

function relatedTo(kind, sources) {
  if (!sources.length) return [];
  const config = resolve(root, "scripts", "release", "jest.related.cjs");
  const run = spawnSync(process.execPath, [join(root, "node_modules", "jest", "bin", "jest.js"), "-c", config, "--listTests", "--json", "--findRelatedTests", ...sources],
    { cwd: root, encoding: "utf-8", env: { ...process.env, SO_RELATED_KIND: kind, SO_AFFECTED: "" }, maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`jest --listTests (${kind}) failed: ${run.stderr.slice(-2000)}`);
  const at = run.stdout.indexOf("[");
  return JSON.parse(run.stdout.slice(at)).map(relative);
}

export function mentionedBy(tests, files, read = (path) => readFileSync(join(root, path), "utf8"), name = basename) {
  const names = files.map((path) => name(path)).filter((text) => text.length > 4);
  if (!names.length) return [];
  return tests.filter((test) => {
    const text = read(test);
    return names.some((name) => text.includes(name));
  });
}

export function affectedPlan(changed, { exists = (path) => existsSync(join(root, path)), allTests = () => git(["ls-files", "src/**/*.test.ts"]), helpers = () => git(["ls-files", "src", "test/support"]).filter((path) => /\.(ts|mts|cjs|mjs|js)$/.test(path) && !/\.(test|stories)\.tsx?$/.test(path)), related = relatedTo, read } = {}) {
  const present = changed.filter(exists);
  const source = present.filter((path) => /\.(ts|tsx|mts|cts|js|cjs|mjs|json)$/.test(path) && /^(src|test|examples)\//.test(path));
  const other = present.filter((path) => !/^src\/.*\.(ts|tsx)$/.test(path));
  const testsWhole = changed.find((path) => TESTS_WHOLE.some((pattern) => pattern.test(path)));
  const storiesWhole = changed.find((path) => STORIES_WHOLE.some((pattern) => pattern.test(path)));
  let tests = "all";
  if (!testsWhole) {
    const everyTest = allTests();
    const text = read ?? ((path) => readFileSync(join(root, path), "utf8"));
    const scanners = everyTest.filter((test) => SCANNER.test(text(test)));
    const scanningHelpers = helpers().filter((path) => SCANNER.test(text(path)));
    scanners.push(...related("tests", scanningHelpers));
    const deleted = changed.filter((path) => !exists(path) && /^src\//.test(path));
    const stem = (path) => basename(path).replace(/\.(tsx?|mts|json)$/, "");
    tests = [...new Set([...related("tests", source), ...scanners, ...mentionedBy(everyTest, other, read), ...mentionedBy(everyTest, deleted, read, stem)])].filter((test) => /\.test\.ts$/.test(test)).sort();
  }
  const stories = storiesWhole ? "all" : [...new Set(related("stories", present.filter((path) => /^src\/.*\.(ts|tsx|json)$/.test(path))))].filter((path) => /\.stories\.tsx$/.test(path)).sort();
  return { changed: present, tests, stories, why: { tests: testsWhole ? `whole suite: ${testsWhole} changed` : null, stories: storiesWhole ? `whole Storybook: ${storiesWhole} changed` : null } };
}

export function writePlan(plan, path = AFFECTED_PATH) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(plan, null, 1)}\n`);
  return path;
}

export function readPlan(path = process.env.SO_AFFECTED) {
  if (!path) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

export const describePlan = (plan) => `jest ${plan.tests === "all" ? `whole suite${plan.why.tests ? ` (${plan.why.tests})` : ""}` : `${plan.tests.length} test file(s)`}; Storybook ${plan.stories === "all" ? `all stories${plan.why.stories ? ` (${plan.why.stories})` : ""}` : `${plan.stories.length} story file(s)`}`;

async function main(argv) {
  const at = argv.indexOf("--base");
  const { mergeBase, files } = changedSince(at >= 0 ? argv[at + 1] : "master");
  const plan = { base: mergeBase, ...affectedPlan(files) };
  if (argv.includes("--write")) writePlan(plan);
  console.log(argv.includes("--json") ? JSON.stringify(plan, null, 1) : `affected since ${mergeBase.slice(0, 8)}: ${plan.changed.length} changed file(s); ${describePlan(plan)}`);
  return 0;
}

const invoked = process.argv[1] ? process.argv[1].replace(/\\/g, "/").toLowerCase() : "";
if (fileURLToPath(import.meta.url).replace(/\\/g, "/").toLowerCase() === invoked) process.exitCode = await main(process.argv.slice(2));
