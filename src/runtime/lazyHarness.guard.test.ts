import { join } from "path";
import { SRC, buildGraph, prodFiles, reachableFrom, rel } from "../../test/support/codeHealth";

const HARNESS = [
  "src/runtime/liveSuite.ts",
  "src/runtime/promiseReadCase.ts",
  "src/runtime/judgeHarness.ts",
  "src/runtime/roleCalibration.ts",
  "src/judge/calibration.ts",
  "src/judge/selfTestCases.ts",
];
const CALIBRATION_PATTERN = /^src\/judge\/\w+Calibration\.ts$/;
const SPIKES = [
  "src/runtime/spikes/editReread.ts",
  "src/runtime/spikes/editRereadHost.ts",
  "src/runtime/spikes/index.ts",
  "src/runtime/spikes/install.ts",
  "src/runtime/spikes/sp6Complications.ts",
  "src/runtime/spikes/swipeBack.ts",
  "src/runtime/spikes/swipeCache.ts",
  "src/runtime/spikes/thoughtCarry.ts",
  "src/runtime/spikes/checkClocks.ts",
  "src/runtime/spikes/relationGraph.ts",
  "src/runtime/spikes/selfEditMemory.ts",
  "src/runtime/spikes/promptCompress.ts",
  "src/runtime/spikes/phraseBans.ts",
  "src/runtime/spikes/cpuReranker.ts",
  "src/runtime/spikes/intentRoute.ts",
];
const SPIKE_PATTERN = /^src\/runtime\/spikes\//;
const DROPPED_SPIKES = [
  "src/runtime/spikes/recommitEdit.ts", "src/runtime/spikes/witnessFilter.ts", "src/runtime/spikes/witnessFilterHost.ts", "src/runtime/wiring/spikes.ts",
  "src/stagecraft/curatorDigest.ts", "src/memory/shortTermAppend.ts",
  "src/runtime/spikes/toolTurnProbe.ts", "src/runtime/spikes/toolTurnSummary.ts",
];
const LAZY_USER_FEATURES = ["src/judge/selfTest.ts", "src/runtime/selfTest.ts", "src/runtime/roleSelfTest.ts", "src/extraction/fixtureRun.ts"];
const LAZY_SHIPPED = ["src/runtime/replyEffort.ts", "src/runtime/replyEffortHost.ts", "src/runtime/replyEffortLive.ts", "src/services/stHost/llamaCpp.ts", "src/utils/replyEffort.ts"];

const LAZY_MEANWHILE = ["src/runtime/agendaProposalsHost.ts", "src/runtime/coordinators/agendaProposalCoordinator.ts", "src/runtime/meanwhilePrompt.ts"];

const LAZY_DIET = ["src/runtime/storyUpdate.ts", "src/judge/director.ts", "src/wizard/provisioning.ts"];

const LAZY_HEADROOM = ["src/runtime/slashCommands.ts", "src/runtime/curatorPassKit.ts", "src/judge/extraction.ts"];

const LAZY_HEADROOM_V30 = ["src/memory/contract.ts", "src/extraction/contract.ts", "src/extraction/sharedRead.ts", "src/judge/useCopy.ts", "src/components/panels/PanelsHost.tsx",
  "src/components/panels/PanelFrame.tsx", "src/runtime/panelGeometry.ts", "src/runtime/panelStore.ts", "src/sprites/visualManifest.ts", "src/runtime/copilotProvisioning.ts", "src/wizard/interview.ts",
  "src/services/stHost/media.ts", "src/runtime/featureControls.ts"];

const LAZY_HEADROOM_K = ["src/runtime/repair.ts", "src/runtime/checks.ts", "src/runtime/checksSetup.ts", "src/runtime/checksExtensions.ts", "src/runtime/checksGame.ts",
  "src/runtime/checksPersona.ts", "src/runtime/checksSprites.ts", "src/runtime/checksTavernOs.ts", "src/runtime/talkControl.ts", "src/runtime/talkDirector.ts"];

const LAZY_DELIVERY = ["src/runtime/delivery/kit.ts", "src/runtime/delivery/render.ts", "src/runtime/delivery/mine.ts"];

const LAZY_POLISH = ["src/polish/plan.ts", "src/polish/guards.ts", "src/polish/windows.ts", "src/polish/prompt.ts", "src/polish/projection.ts", "src/polish/ledger.ts",
  "src/polish/text.ts", "src/runtime/polish/install.ts", "src/runtime/polish/shadow.ts", "src/runtime/polish/standIn.ts", "src/services/stHost/polishWrite.ts"];

const LAZY_LORE_WIRING = ["src/runtime/wiring/lore.ts", "src/runtime/loreSelect.ts", "src/runtime/worldInfoScanHost.ts"];

const LAZY_RUNTIME_WIRING = ["src/runtime/wiring/kit.ts", "src/runtime/wiring/scheduler.ts", "src/runtime/wiring/judgeScene.ts", "src/runtime/wiring/talk.ts",
  "src/runtime/wiring/generation.ts", "src/runtime/wiring/trace.ts", "src/runtime/wiring/feedback.ts"];

const WARM_BATCH = ["src/sprites/builder/batchHost.ts", "src/sprites/builder/batchLease.ts"];

const isHarness = (path: string) => HARNESS.includes(path) || CALIBRATION_PATTERN.test(path) || SPIKE_PATTERN.test(path);
const ENTRY = join(SRC, "index.tsx");

const staticReach = (files: string[], read?: (path: string) => string) =>
  [...reachableFrom(buildGraph(files, { includeDynamic: false }, read), ENTRY, read)].map(rel);

describe("harness, calibration and spike modules ship as lazy chunks, never in the main entry (v2.5 plan 12 D3, one build 2026-10-07)", () => {
  const files = prodFiles();

  it("no harness module is statically reachable from src/index.tsx", () => {
    expect(staticReach(files).filter(isHarness)).toEqual([]);
  });

  it("the self-tests the settings panel runs load lazily, not with the entry", () => {
    expect(staticReach(files).filter((path) => LAZY_USER_FEATURES.includes(path))).toEqual([]);
  });

  it("the reply effort overlay ships but loads as its own chunk, never with the entry", () => {
    const present = new Set(files.map(rel));
    expect(LAZY_SHIPPED.filter((path) => !present.has(path))).toEqual([]);
    expect(staticReach(files).filter((path) => LAZY_SHIPPED.includes(path))).toEqual([]);
    expect(LAZY_SHIPPED.filter(isHarness)).toEqual([]);
  });

  it("v2.8: the meanwhile proposal pass ships in play but loads as its own chunk, never with the entry", () => {
    const present = new Set(files.map(rel));
    expect(LAZY_MEANWHILE.filter((path) => !present.has(path))).toEqual([]);
    expect(staticReach(files).filter((path) => LAZY_MEANWHILE.includes(path))).toEqual([]);
  });

  it("v2.9 plan 02: the voice and delivery renderer and per-speaker miner load as their own chunk, never with the entry", () => {
    const present = new Set(files.map(rel));
    expect(LAZY_DELIVERY.filter((path) => !present.has(path))).toEqual([]);
    expect(staticReach(files).filter((path) => LAZY_DELIVERY.includes(path))).toEqual([]);
  });

  it("v2.9 plan 03: the reply polish core, its host and its writer load as their own chunk, never with the entry", () => {
    const present = new Set(files.map(rel));
    expect(LAZY_POLISH.filter((path) => !present.has(path))).toEqual([]);
    expect(staticReach(files).filter((path) => LAZY_POLISH.includes(path))).toEqual([]);
  });

  it("v3.0 71: the lore wiring ships as a kit index.tsx preloads before startRuntime, never with the entry", () => {
    const present = new Set(files.map(rel));
    expect(LAZY_LORE_WIRING.filter((path) => !present.has(path))).toEqual([]);
    expect(staticReach(files).filter((path) => LAZY_LORE_WIRING.includes(path))).toEqual([]);
  });

  it("v3.0 83: the runtime wiring ships as a kit index.tsx preloads before startRuntime, never with the entry", () => {
    const present = new Set(files.map(rel));
    expect(LAZY_RUNTIME_WIRING.filter((path) => !present.has(path))).toEqual([]);
    expect(staticReach(files).filter((path) => LAZY_RUNTIME_WIRING.includes(path))).toEqual([]);
  });

  it("control: a planted static import of the delivery kit from the entry is reached", () => {
    const planted = join(SRC, "index.tsx");
    const fs = require("fs") as typeof import("fs");
    const read = (path: string) => (path === planted ? `${fs.readFileSync(path, "utf8")}
export { deliveryLines } from "./runtime/delivery/kit";
` : fs.readFileSync(path, "utf8"));
    expect(staticReach(files, read).filter((path) => LAZY_DELIVERY.includes(path))).toEqual(expect.arrayContaining(LAZY_DELIVERY));
  });

  it("control: a planted static import of the meanwhile host from the entry is reached", () => {
    const planted = join(SRC, "index.tsx");
    const fs = require("fs") as typeof import("fs");
    const read = (path: string) => (path === planted ? `${fs.readFileSync(path, "utf8")}
export { attachAgendaProposals } from "./runtime/agendaProposalsHost";
` : fs.readFileSync(path, "utf8"));
    expect(staticReach(files, read).filter((path) => LAZY_MEANWHILE.includes(path))).toEqual(expect.arrayContaining(LAZY_MEANWHILE));
  });

  it("control: a planted static import of the reply effort host from the entry is reached", () => {
    const planted = join(SRC, "index.tsx");
    const fs = require("fs") as typeof import("fs");
    const read = (path: string) => (path === planted ? `${fs.readFileSync(path, "utf8")}
export { startLiveReplyEffort } from "./runtime/replyEffortLive";
` : fs.readFileSync(path, "utf8"));
    expect(staticReach(files, read).filter((path) => LAZY_SHIPPED.includes(path))).toEqual(expect.arrayContaining(LAZY_SHIPPED));
  });

  it("control: a planted static import of a spike module from the stagecraft barrel fails", () => {
    const store = join(SRC, "stagecraft", "index.ts");
    const fs = require("fs") as typeof import("fs");
    const read = (path: string) => (path === store ? `${fs.readFileSync(path, "utf8")}\nexport * from "../runtime/spikes/swipeBack";\n` : fs.readFileSync(path, "utf8"));
    expect(staticReach(files, read).filter(isHarness)).toContain("src/runtime/spikes/swipeBack.ts");
  });

  it("every listed harness module exists, so the list cannot rot into a vacuous pass", () => {
    const present = new Set(files.map(rel));
    expect(HARNESS.filter((path) => !present.has(path))).toEqual([]);
    expect(files.map(rel).filter((path) => CALIBRATION_PATTERN.test(path)).length).toBeGreaterThanOrEqual(6);
    expect(SPIKES.filter((path) => !present.has(path))).toEqual([]);
    expect(files.map(rel).filter((path) => SPIKE_PATTERN.test(path)).sort()).toEqual([...SPIKES].sort());
  });

  it("control: a planted static import of a plan-09 spike module from the entry fails", () => {
    const planted = join(SRC, "index.tsx");
    const fs = require("fs") as typeof import("fs");
    const read = (path: string) => (path === planted ? `${fs.readFileSync(path, "utf8")}\nimport { SwipeBack } from "./runtime/spikes/swipeBack";\nvoid SwipeBack;\n` : fs.readFileSync(path, "utf8"));
    expect(staticReach(files, read).filter(isHarness)).toEqual(expect.arrayContaining(["src/runtime/spikes/swipeBack.ts", "src/runtime/spikes/swipeCache.ts"]));
  });

  it("control: a planted static import of the live suite from the entry fails", () => {
    const planted = join(SRC, "index.tsx");
    const read = (path: string) => (path === planted ? 'import { registerLiveSuite } from "./runtime/liveSuite";\nregisterLiveSuite();\n' : require("fs").readFileSync(path, "utf8"));
    expect(staticReach(files, read).filter(isHarness)).toContain("src/runtime/liveSuite.ts");
  });

  it("control: a planted static import of a plan 09 spike module from the runtime fails", () => {
    const runtime = join(SRC, "runtime", "index.ts");
    const fs = require("fs") as typeof import("fs");
    const read = (path: string) => (path === runtime ? `import { installSpikes } from "./spikes";\nvoid installSpikes;\n${fs.readFileSync(path, "utf8")}` : fs.readFileSync(path, "utf8"));
    expect(staticReach(files, read).filter(isHarness)).toEqual(expect.arrayContaining(["src/runtime/spikes/index.ts", "src/runtime/spikes/swipeBack.ts", "src/runtime/spikes/swipeCache.ts"]));
  });

  it("control: re-exporting the calibrations from a judge module the runtime imports fails", () => {
    const barrel = join(SRC, "judge", "scene.ts");
    const fs = require("fs") as typeof import("fs");
    const read = (path: string) => (path === barrel ? `${fs.readFileSync(path, "utf8")}\nexport * from "./sceneCalibration";\n` : fs.readFileSync(path, "utf8"));
    expect(staticReach(files, read).filter(isHarness)).toContain("src/judge/sceneCalibration.ts");
  });

  it("v2.6 plan 03: a dropped spike's modules are gone from the source tree", () => {
    const present = new Set(files.map(rel));
    expect(DROPPED_SPIKES.filter((path) => present.has(path))).toEqual([]);
  });

  it("control: a planted static import of a dropped spike reaches no module", () => {
    const planted = join(SRC, "index.tsx");
    const fs = require("fs") as typeof import("fs");
    const read = (path: string) => (path === planted ? `${fs.readFileSync(path, "utf8")}
import "./runtime/spikes/recommitEdit";
import "./runtime/spikes/witnessFilter";
import "./runtime/spikes/witnessFilterHost";
import "./runtime/wiring/spikes";
import "./stagecraft/curatorDigest";
import "./memory/shortTermAppend";
import "./runtime/spikes/toolTurnProbe";
import "./runtime/spikes/toolTurnSummary";
` : fs.readFileSync(path, "utf8"));
    const reached = staticReach(files, read);
    expect(reached.filter((path) => DROPPED_SPIKES.includes(path))).toEqual([]);
    expect(reached.length).toBe(staticReach(files).length);
  });

  it("control: a planted static import of a plan-09 spike module fails (v2.5 plan 09 rule 2)", () => {
    const planted = join(SRC, "runtime", "index.ts");
    const fs = require("fs") as typeof import("fs");
    const read = (path: string) => (path === planted ? `import { installSpikes } from "./spikes/install";\n${fs.readFileSync(path, "utf8")}` : fs.readFileSync(path, "utf8"));
    expect(staticReach(files, read).filter(isHarness)).toEqual(expect.arrayContaining(["src/runtime/spikes/install.ts", "src/runtime/spikes/sp6Complications.ts"]));
  });

  it("SP5.b (v2.7 02 C1): the story scenario ships in the prod entry graph, and its spike modules are gone", () => {
    expect(staticReach(files)).toEqual(expect.arrayContaining(["src/runtime/storyScenario.ts", "src/runtime/storyScenarioHost.ts", "src/services/stHost/chatScenario.ts"]));
    expect(files.map(rel).filter((path) => /spikes\/sp5/.test(path))).toEqual([]);
  });

  it("SP8.b (v2.7 02 C13): the curator tiers ship in the prod entry graph, through the stagecraft barrel, and are not a lazy harness module", () => {
    expect(staticReach(files)).toContain("src/stagecraft/curatorTiers.ts");
    expect(isHarness("src/stagecraft/curatorTiers.ts")).toBe(false);
  });

  it("v2.7 31 §B: the warm-batch lease is reached only through a dynamic import, never statically from the sprites chunk", () => {
    const sprites = join(SRC, "sprites", "start.tsx");
    const present = new Set(files.map(rel));
    expect(WARM_BATCH.filter((path) => !present.has(path))).toEqual([]);
    const fromSprites = [...reachableFrom(buildGraph(files, { includeDynamic: false }), sprites)].map(rel);
    expect(fromSprites.filter((path) => WARM_BATCH.includes(path))).toEqual([]);
    const staticImporters = [...buildGraph(files, { includeDynamic: false }).entries()]
      .filter(([from, targets]) => !WARM_BATCH.includes(rel(from)) && targets.some((target) => WARM_BATCH.includes(rel(target)))).map(([from]) => rel(from));
    expect(staticImporters).toEqual([]);
    expect(staticReach(files).filter((path) => WARM_BATCH.includes(path))).toEqual([]);
    expect([...reachableFrom(buildGraph(files, { includeDynamic: true }), sprites)].map(rel)).toEqual(expect.arrayContaining(WARM_BATCH));
  });

  it("control: a planted static import of the warm-batch host in the sprites start is reached", () => {
    const sprites = join(SRC, "sprites", "start.tsx");
    const fs = require("fs") as typeof import("fs");
    const read = (path: string) => (path === sprites ? `import { beginSpriteBatch } from "./builder/batchHost";\nvoid beginSpriteBatch;\n${fs.readFileSync(path, "utf8")}` : fs.readFileSync(path, "utf8"));
    expect([...reachableFrom(buildGraph(files, { includeDynamic: false }, read), sprites, read)].map(rel)).toEqual(expect.arrayContaining(WARM_BATCH));
  });

  it("bundle diet 2026-10-17: the story update, the judge director and wizard provisioning load as their own chunks, never with the entry", () => {
    const present = new Set(files.map(rel));
    expect(LAZY_DIET.filter((path) => !present.has(path))).toEqual([]);
    expect(staticReach(files).filter((path) => LAZY_DIET.includes(path))).toEqual([]);
    expect([...reachableFrom(buildGraph(files, { includeDynamic: true }), ENTRY)].map(rel)).toEqual(expect.arrayContaining(LAZY_DIET));
  });

  it("bundle headroom 2026-10-25: slash commands, the curator pass kit and the judged typed read load as their own chunks", () => {
    const present = new Set(files.map(rel));
    expect(LAZY_HEADROOM.filter((path) => !present.has(path))).toEqual([]);
    expect(staticReach(files).filter((path) => LAZY_HEADROOM.includes(path))).toEqual([]);
    expect([...reachableFrom(buildGraph(files, { includeDynamic: true }), ENTRY)].map(rel)).toEqual(expect.arrayContaining(LAZY_HEADROOM));
  });

  it("v3.0 43 K: the check registry and speaker direction load as their own chunks, preloaded before the runtime starts", () => {
    const present = new Set(files.map(rel));
    expect(LAZY_HEADROOM_K.filter((path) => !present.has(path))).toEqual([]);
    expect(staticReach(files).filter((path) => LAZY_HEADROOM_K.includes(path))).toEqual([]);
    expect([...reachableFrom(buildGraph(files, { includeDynamic: true }), ENTRY)].map(rel)).toEqual(expect.arrayContaining(LAZY_HEADROOM_K));
  });

  it("v3.0 24: read and pass prompts, judge use copy, floating panel frame, visual manifest helpers and wizard provisioning load as their own chunks", () => {
    const present = new Set(files.map(rel));
    expect(LAZY_HEADROOM_V30.filter((path) => !present.has(path))).toEqual([]);
    expect(staticReach(files).filter((path) => LAZY_HEADROOM_V30.includes(path))).toEqual([]);
    expect([...reachableFrom(buildGraph(files, { includeDynamic: true }), ENTRY)].map(rel)).toEqual(expect.arrayContaining(LAZY_HEADROOM_V30));
  });

  it("control: a planted barrel re-export of the read prompt is reached", () => {
    const barrel = join(SRC, "extraction", "index.ts");
    const fs = require("fs") as typeof import("fs");
    const read = (path: string) => (path === barrel ? `${fs.readFileSync(path, "utf8")}\nexport * from "./sharedRead";\n` : fs.readFileSync(path, "utf8"));
    expect(staticReach(files, read)).toEqual(expect.arrayContaining(["src/extraction/sharedRead.ts", "src/extraction/contract.ts", "src/memory/contract.ts"]));
  });

  it("SP7.b: the seeded chance seam ships in the prod entry graph, and its spike module is gone", () => {
    expect(staticReach(files)).toEqual(expect.arrayContaining(["src/engine/chance.ts", "src/runtime/chance.ts"]));
    expect(files.map(rel)).not.toContain("src/runtime/spikes/sp7Chance.ts");
  });
});
