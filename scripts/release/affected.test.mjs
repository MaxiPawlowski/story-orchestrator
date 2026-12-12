import { strict as assert } from "node:assert";
import { test } from "node:test";
import { affectedPlan, mentionedBy } from "./affected.mjs";
import { affectedEnv } from "./gates.mjs";
import { storybookScope } from "./storybookGate.mjs";

const files = {
  "src/a.test.ts": "import { a } from './a';",
  "src/guard.test.ts": "const all = readdirSync(src);",
  "src/fixture.test.ts": "readFileSync('test/fixtures/x.story.json')",
  "src/viaHelper.test.ts": "import { walk } from '../test/support/walk';",
  "test/support/walk.ts": "export const walk = (dir) => readdirSync(dir);",
};
const deps = (relatedTests = [], relatedStories = []) => ({
  exists: () => true,
  allTests: () => Object.keys(files),
  helpers: () => ["test/support/walk.ts"],
  read: (path) => files[path],
  related: (kind, sources) => (sources.includes("test/support/walk.ts") ? ["src/viaHelper.test.ts"] : sources.length ? (kind === "tests" ? relatedTests : relatedStories) : []),
});

test("affected: related tests plus directory-scanning guards, stories that import the change", () => {
  const plan = affectedPlan(["src/a.ts"], deps(["src/a.test.ts"], ["src/A.stories.tsx"]));
  assert.deepEqual(plan.tests, ["src/a.test.ts", "src/guard.test.ts", "src/viaHelper.test.ts"]);
  assert.deepEqual(plan.stories, ["src/A.stories.tsx"]);
});

test("affected: a changed fixture runs the tests that name it, and no story", () => {
  const plan = affectedPlan(["test/fixtures/x.story.json"], deps());
  assert.deepEqual(plan.tests, ["src/fixture.test.ts", "src/guard.test.ts", "src/viaHelper.test.ts"]);
  assert.deepEqual(plan.stories, []);
});

test("affected: config and CSS changes widen to everything", () => {
  assert.equal(affectedPlan(["jest.config.cjs"], deps()).tests, "all");
  assert.equal(affectedPlan(["package.json"], deps()).stories, "all");
  assert.equal(affectedPlan(["src/styles/kit.css"], deps()).stories, "all");
  assert.notEqual(affectedPlan(["src/styles/kit.css"], deps()).tests, "all");
  assert.equal(affectedPlan([".storybook/preview.ts"], deps()).stories, "all");
});

test("affected: a deleted module runs the tests that name it, guards still run", () => {
  const plan = affectedPlan(["src/fixture.ts"], { ...deps(["src/a.test.ts"]), exists: () => false });
  assert.deepEqual(plan.tests, ["src/fixture.test.ts", "src/guard.test.ts", "src/viaHelper.test.ts"]);
});

test("mentionedBy ignores names too short to be specific", () => {
  assert.deepEqual(mentionedBy(["src/a.test.ts"], ["x.md"], (path) => files[path]), []);
});

test("gates pass the plan only to jest and Storybook, and --cached to the replay", () => {
  const env = { A: "1" };
  assert.equal(affectedEnv("test", env, "p.json").SO_AFFECTED, "p.json");
  assert.equal(affectedEnv("test-storybook:ci", env, "p.json").SO_AFFECTED, "p.json");
  assert.equal(affectedEnv("test:replay", env, "p.json").SO_AFFECTED, undefined);
  assert.equal(affectedEnv("test:replay", env, "p.json").SO_REPLAY_CACHED, "1");
  assert.equal(affectedEnv("build", env, "p.json"), env);
  assert.equal(affectedEnv("test", env, null), env);
});

test("storybook gate skips only when the plan names no story", () => {
  assert.equal(storybookScope(null).run, true);
  assert.equal(storybookScope({ stories: "all" }).run, true);
  assert.equal(storybookScope({ stories: [] }).run, false);
  assert.equal(storybookScope({ stories: ["src/A.stories.tsx"] }).run, true);
});
