import { codexFactKey, parseStory, parseStoryOrThrow, type EngineState, type NormalizedStory, type Story } from "@engine/index";
import { evaluateGate } from "@engine/gates";
import { heldLoreWhile } from "@engine/loreWhile";
import { valueReader } from "@engine/quests";
import { INJECTION_REGISTRY } from "@constants/injectionRegistry";
import { discoveryLine, discoveryOffer, isEffort } from "@pacing/discovery";
import { STUCK_GENERIC_LINE } from "@pacing/stuck";
import { emptyLabels } from "@utils/emptyLabels";
import { runDiagnostics } from "../studio/diagnostics";
import type { PromptHost } from "./hostPorts";
import type { TensionRuntimeState } from "./types";
import { PacingCoordinator } from "./coordinators/pacingCoordinator";

const DEBT = "The keeper owes the harbour a debt.";
const LAMP = "The keeper lit the false lamp.";

const raw = (discoveries: unknown = ["people:keeper.debt", "people:keeper.lamp"], extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "harbour", title: "Harbour", description: "",
  qualities: [{ key: "admits", type: "int", source: "extractor", rubric: "How much the keeper has admitted, 0-2." }],
  checkpoints: [
    { id: "pier", name: "Pier", objective: "Learn what the keeper hides.", type: "anchor", start: true, discoveries,
      leads: ["a gull drops a torn page"], stuck_after: 1 },
    { id: "after", name: "After", objective: "Leave.", type: "anchor" },
  ],
  transitions: [{ from: "pier", to: "after", priority: 1, gate: { q: "admits", op: ">=", v: 3 } }],
  roster: [],
  codex: { people: [{ id: "keeper", name: "Keeper", known_when: "start", facts: [
    { id: "debt", text: DEBT, known_when: { q: "admits", op: ">=", v: 1 } },
    { id: "lamp", text: LAMP, known_when: { q: "admits", op: ">=", v: 2 } },
  ] }] },
  ...extra,
});

const turns = (...texts: string[]) => texts.map((text, index) => ({ id: index * 2 + 1, text }));
const DEBT_KEY = codexFactKey("people", "keeper", "debt");

describe("v3.0 88 E1: checkpoint discoveries validate against the codex", () => {
  it("keeps an ordered list of known facts and refuses unknown, duplicate or malformed refs", () => {
    expect(parseStoryOrThrow(raw()).checkpointById.pier.discoveries).toEqual(["people:keeper.debt", "people:keeper.lamp"]);
    const errors = (value: unknown) => {
      const parsed = parseStory(raw(value));
      return Array.isArray(parsed) ? parsed.map((error) => error.path) : [];
    };
    expect(errors(["people:keeper.ghost"])).toEqual(["checkpoints.0.discoveries.0"]);
    expect(errors(["people:keeper.debt", "people:keeper.debt"])).toEqual(["checkpoints.0.discoveries"]);
    expect(errors(["keeper.debt"])).toEqual(["checkpoints.0.discoveries.0"]);
    expect(errors([])).toEqual(["checkpoints.0.discoveries"]);
  });
});

describe("v3.0 88 E2: the dispenser offers the next fact on effort, one at a time", () => {
  const story = parseStoryOrThrow(raw());
  const pier = story.checkpointById.pier;
  it("counts a question or an investigation verb as effort, not chatter", () => {
    expect(isEffort("Who paid you?")).toBe(true);
    expect(isEffort("I search the boathouse.")).toBe(true);
    expect(isEffort("I sit down and rest.")).toBe(false);
  });

  it("offers the first unknown fact once efforts outnumber found facts, keeps it until its latch lands, then moves on", () => {
    expect(discoveryOffer(story, pier, {}, turns("Nice evening."))).toBeNull();
    expect(discoveryOffer(story, pier, {}, turns("Nice evening.", "What do you owe?"))).toMatchObject({ ref: "people:keeper.debt", text: DEBT });
    expect(discoveryOffer(story, pier, {}, turns("What do you owe?", "I sit."))).toMatchObject({ ref: "people:keeper.debt" });
    expect(discoveryOffer(story, pier, { [DEBT_KEY]: 4 }, turns("What do you owe?"))).toBeNull();
    expect(discoveryOffer(story, pier, { [DEBT_KEY]: 4 }, turns("What do you owe?", "I examine the lamp."))).toMatchObject({ ref: "people:keeper.lamp", text: LAMP });
  });

  it("composes one line with no empty label", () => {
    expect(discoveryLine(DEBT)).toContain(DEBT);
    expect(emptyLabels(discoveryLine(DEBT))).toEqual([]);
  });
});

const steering = (built: NormalizedStory, rows: unknown[], opts: { on?: boolean; safe?: (text: string) => boolean } = {}) => {
  const blocks = new Map<string, string>();
  const prompt = {
    setStoryExtensionPrompt: (key: string, value: string) => { blocks.set(key, value); },
    clearStoryExtensionPrompt: (key: string) => { blocks.delete(key); },
  } as unknown as PromptHost;
  let tension: TensionRuntimeState = { levels: [], smoothed: null, history: [] };
  const state: EngineState = {
    blackboard: { values: {}, versions: {}, latched: {} } as unknown as EngineState["blackboard"], activeCheckpointId: "pier", visitedAnchors: ["pier"],
    visitedPath: ["pier"], boundary: 3, checkpointStartedBoundary: 0, checkpointStartedAt: 0, checkpointStartedMessageId: 0, lastMessageId: rows.length - 1, chatLength: rows.length,
  };
  const pacing = new PacingCoordinator({
    getStory: () => built, getState: () => state, getStateLog: () => [], getTensionTarget: () => undefined, getTension: () => tension,
    setTension: (next) => { tension = next; }, getPacing: () => ({ alpha: 0.5, shapeOverride: null, hintEnabled: false }),
    hosts: { prompt, chat: { chatRows: () => rows } }, discoveries: () => opts.on ?? true, stuckLadder: () => true, leadSafe: opts.safe,
  });
  pacing.updateSteering();
  return blocks.get(INJECTION_REGISTRY.checkpointGuidance.key) ?? "";
};

const chat = (...lines: string[]) => [{ mes: "The keeper looks away.", is_user: false, name: "Keeper" },
  ...lines.flatMap((line) => [{ mes: line, is_user: true, name: "Max" }, { mes: "Waves.", is_user: false, name: "Keeper" }])];

describe("v3.0 88 E2: the guidance block and the stuck ladder", () => {
  const story = parseStoryOrThrow(raw());
  it("carries the offer line while the switch is on; the stuck ladder's first lead waits", () => {
    const text = steering(story, chat("What do you owe?", "I wait.", "I wait."));
    expect(text).toContain(discoveryLine(DEBT));
    expect(text).not.toContain("a gull drops a torn page");
    expect(steering(story, chat("What do you owe?"), { on: false })).not.toContain(DEBT);
  });

  it("never offers a fact the safety filter refuses, and the ladder then speaks", () => {
    const text = steering(story, chat("What do you owe?", "I wait.", "I wait."), { safe: (line) => !line.includes("keeper owes") });
    expect(text).not.toContain(DEBT);
    expect(text.includes("a gull drops a torn page") || text.includes(STUCK_GENERIC_LINE)).toBe(true);
  });
});

describe("v3.0 88 E3: withholding by lore_while on the earlier fact's latch", () => {
  it("an unset latch is false for every comparison, so the gated entry stays off until the fact is known", () => {
    const gate = { q: DEBT_KEY, op: ">=" as const, v: 0 };
    expect(evaluateGate(gate, valueReader({}))).toBe(false);
    expect(evaluateGate({ q: DEBT_KEY, op: "!=" as const, v: 0 }, valueReader({}))).toBe(false);
    expect(evaluateGate({ not: gate }, valueReader({}))).toBe(true);
    const rows = [{ id: "lamp-lore", when: gate, world_info: { enable: [{ lorebook: "Harbour", comments: ["False lamp"] }] } }];
    expect(heldLoreWhile({ lore_while: rows as never }, {}).length).toBe(0);
    expect(heldLoreWhile({ lore_while: rows as never }, { [DEBT_KEY]: 5 }).length).toBe(1);
  });

  it("Studio warns when a discovery is written in an entry the beat enables without a lore_while", () => {
    const enabling = raw(undefined, {});
    (enabling.checkpoints as Array<Record<string, unknown>>)[0].effects = { world_info: { enable: [{ lorebook: "Harbour", comments: ["False lamp"] }] } };
    const entries = () => [{ comment: "False lamp", tokens: 20, disabled: false, content: "Everyone says the keeper lit the false lamp that night." }];
    const codes = (story: Record<string, unknown>) => runDiagnostics(story as unknown as Story, { loreEntries: entries })
      .filter((entry) => entry.code === "discovery-in-open-lore").map((entry) => entry.path);
    expect(codes(enabling)).toEqual(["checkpoints.0.discoveries.1"]);
    expect(codes({ ...enabling, lore_while: [{ id: "lamp", when: { q: DEBT_KEY, op: ">=", v: 0 }, world_info: { enable: [{ lorebook: "Harbour", comments: ["False lamp"] }] } }] })).toEqual([]);
  });
});

describe("v3.0 88 E4: the wizard sets discoveries through its own tool", () => {
  it("setDiscoveries reads into an op, applies, and refuses a ref the codex lacks", async () => {
    const { checkToolCall } = await import("../copilot/agent/tools");
    const { applyDiscoveryOp, discoveryOpProblem } = await import("../copilot/agent/discoveryOps");
    const checked = checkToolCall({ tool: "setDiscoveries", args: { id: "pier", discoveries: ["people:keeper.lamp"] } });
    expect(checked.ok && "op" in checked ? checked.op : null).toEqual({ kind: "setDiscoveries", id: "pier", discoveries: ["people:keeper.lamp"] });
    const draft = raw(undefined) as unknown as Story;
    expect(applyDiscoveryOp(draft, { kind: "setDiscoveries", id: "pier", discoveries: ["people:keeper.lamp"] }).checkpoints[0].discoveries).toEqual(["people:keeper.lamp"]);
    expect(discoveryOpProblem(draft, { kind: "setDiscoveries", id: "pier", discoveries: ["people:keeper.ghost"] })).toContain("not a fact in the codex");
    expect(discoveryOpProblem(draft, { kind: "setDiscoveries", id: "nowhere", discoveries: [] })).toContain("not a checkpoint");
  });
});
