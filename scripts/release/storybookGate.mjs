#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readPlan } from "./affected.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

export function storybookScope(plan) {
  if (!plan || plan.stories === "all") return { run: true, label: "all stories" };
  if (!plan.stories.length) return { run: false, label: "no story reaches the change" };
  return { run: true, label: `${plan.stories.length} affected story file(s)` };
}

function step(args) {
  return spawnSync(process.execPath, args, { cwd: root, stdio: "inherit", env: process.env }).status ?? 1;
}

function main(argv) {
  const scope = storybookScope(readPlan());
  if (!scope.run) {
    console.log(`[storybook-gate] skipped: ${scope.label}`);
    return 0;
  }
  console.log(`[storybook-gate] ${scope.label}`);
  const built = step([resolve(root, "node_modules", "storybook", "bin", "index.cjs"), "build", "--output-dir", ".sb-static", "--disable-telemetry"]);
  if (built !== 0) return built;
  return step([resolve(root, "scripts", "release", "storybookCi.mjs"), ...argv]);
}

const invoked = process.argv[1] ? process.argv[1].replace(/\\/g, "/").toLowerCase() : "";
if (fileURLToPath(import.meta.url).replace(/\\/g, "/").toLowerCase() === invoked) process.exitCode = main(process.argv.slice(2));
