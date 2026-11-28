import { gatedWorldInfo, parseStory, parseStoryOrThrow, StoryEngine, type NormalizedStory } from "@engine/index";
import { heldLoreWhile, loreWhileMoved, loreWhileWorldInfo } from "@engine/loreWhile";
import { scanGatePlan, type ScanGate } from "./scanGatePlan";
import { earnedSwitches, setLoreWhileReader, worldInfoPlan } from "./worldInfoGates";
import { sanitizeGlobalSettings } from "./settingsModel";

const storm = (v: boolean) => ({ q: "storm", op: "==", v });

const raw = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "lore-while-lab",
  title: "Lore while lab",
  description: "Lore present while a gate holds.",
  qualities: [
    { key: "storm", type: "bool", source: "extractor", rubric: "Whether a storm is raging." },
    { key: "mood", type: "enum", values: ["calm", "tense"], source: "extractor", rubric: "The room's mood." },
  ],
  checkpoints: [
    { id: "start", name: "Start", objective: "Arrive.", type: "intermediate", start: true, effects: { world_info: { enable: [{ lorebook: "Lab World", comments: ["Harbour"] }] } } },
    { id: "end", name: "End", objective: "Leave.", type: "anchor" },
  ],
  transitions: [{ from: "start", to: "end", priority: 0, gate: { q: "mood", op: "==", v: "tense" } }],
  roster: [],
  lore_while: [
    { id: "storm-lore", when: storm(true), world_info: { enable: [{ lorebook: "Lab World", comments: ["Storm"] }] } },
    { id: "calm-harbour", when: { q: "mood", op: "==", v: "tense" }, world_info: { disable: [{ lorebook: "Lab World", comments: ["Harbour"] }] } },
  ],
  ...patch,
});

const story = (patch: Record<string, unknown> = {}): NormalizedStory => parseStoryOrThrow(raw(patch));

const paths = (patch: Record<string, unknown>) => {
  const parsed = parseStory(raw(patch));
  return Array.isArray(parsed) ? parsed.map((error) => error.path) : [];
};

const onIn = (gate: ScanGate, comment: string): boolean | undefined => gate.get("lab world")?.entries.get(comment);

const planFor = (loaded: NormalizedStory, values: Record<string, unknown>, path: string[] = ["start"]) => scanGatePlan([loaded], loaded, path, earnedSwitches(loaded, values));

afterEach(() => setLoreWhileReader(() => true));

describe("v3.0 64 F1 lore_while: the authored field", () => {
  test("parses into rows of id, gate and world_info switches", () => {
    const loaded = story();
    expect(loaded.lore_while).toEqual([
      { id: "storm-lore", when: storm(true), world_info: { enable: [{ lorebook: "Lab World", comments: ["Storm"] }], disable: [] } },
      { id: "calm-harbour", when: { q: "mood", op: "==", v: "tense" }, world_info: { enable: [], disable: [{ lorebook: "Lab World", comments: ["Harbour"] }] } },
    ]);
  });

  test("refuses a bad shape, an unknown quality, an empty switch, a lifetime, a duplicate id and an unknown key", () => {
    expect(paths({ lore_while: { id: "x" } })).toEqual(["lore_while"]);
    expect(paths({ lore_while: [{ id: "a", when: { q: "nope", op: "==", v: true }, world_info: { enable: [{ lorebook: "Lab World", comments: ["Storm"] }] } }] })).toEqual(["lore_while.0.when"]);
    expect(paths({ lore_while: [{ id: "a", when: storm(true), world_info: {} }] })).toEqual(["lore_while.0.world_info"]);
    expect(paths({ lore_while: [{ id: "a", when: storm(true), world_info: { enable: [{ lorebook: "Lab World", comments: ["Storm"], until: "end" }] } }] }))
      .toEqual(["lore_while.0.world_info.enable.0.until"]);
    expect(paths({ lore_while: [{ id: "a", when: storm(true), world_info: { enable: [{ lorebook: "Lab World", comments: ["Storm"], lasting: true }] } }] }))
      .toEqual(["lore_while.0.world_info.enable.0.lasting"]);
    const row = { id: "a", when: storm(true), world_info: { enable: [{ lorebook: "Lab World", comments: ["Storm"] }] } };
    expect(paths({ lore_while: [row, row] })).toEqual(["lore_while.1.id"]);
    expect(paths({ lore_while: [{ ...row, id: "" }] })).toEqual(["lore_while.0.id"]);
    expect(paths({ lore_while: [{ ...row, extra: 1 }] })).toEqual(["lore_while.0.extra"]);
    expect(paths({ lore_while: [{ ...row, when: undefined }] })).toEqual(["lore_while.0.when"]);
  });

  test("its entries join the story's gated set, from the parsed story and from the raw record alike", () => {
    expect([...(gatedWorldInfo([story()]).get("Lab World") ?? [])].sort()).toEqual(["Harbour", "Storm"]);
    expect([...(gatedWorldInfo([raw()]).get("Lab World") ?? [])].sort()).toEqual(["Harbour", "Storm"]);
  });

  test("the install switch is on by default", () => {
    expect(sanitizeGlobalSettings(undefined).worldInfo.loreWhile).toBe(true);
    expect(sanitizeGlobalSettings({ worldInfo: { loreWhile: false } }).worldInfo.loreWhile).toBe(false);
  });
});

describe("v3.0 64 F1 lore_while: evaluated in the WI plan against the current blackboard", () => {
  const loaded = story();

  test("an entry is on while its gate holds and off again when it stops; unset reads as not holding", () => {
    expect(onIn(planFor(loaded, { storm: true }), "Storm")).toBe(true);
    expect(onIn(planFor(loaded, { storm: false }), "Storm")).toBe(false);
    expect(onIn(planFor(loaded, {}), "Storm")).toBe(false);
    expect(heldLoreWhile(loaded, { storm: true }).map((row) => row.id)).toEqual(["storm-lore"]);
    expect(loreWhileWorldInfo(loaded, { storm: false })).toEqual([]);
  });

  test("a disable holds over the path while its gate holds, and the path's state comes back after", () => {
    expect(onIn(planFor(loaded, { mood: "calm" }), "Harbour")).toBe(true);
    expect(onIn(planFor(loaded, { mood: "tense" }), "Harbour")).toBe(false);
    expect(onIn(planFor(loaded, { mood: "calm" }), "Harbour")).toBe(true);
  });

  test("the file plan agrees with the scan plan", () => {
    const switches = earnedSwitches(loaded, { storm: true });
    const book = worldInfoPlan(loaded, ["start"], switches.consequences, switches.earned).find((plan) => plan.lorebook === "Lab World");
    expect(book?.enable.sort()).toEqual(["Harbour", "Storm"]);
    expect(book?.disable).toEqual([]);
  });

  test("with the switch off nothing is evaluated and the entries rest off", () => {
    setLoreWhileReader(() => false);
    expect(onIn(planFor(loaded, { storm: true }), "Storm")).toBe(false);
    expect(onIn(planFor(loaded, { mood: "tense" }), "Harbour")).toBe(true);
  });

  test("a story without lore_while is unchanged", () => {
    const plain = story({ lore_while: undefined });
    expect(earnedSwitches(plain, { storm: true })).toEqual({ consequences: [], earned: [] });
    expect(onIn(planFor(plain, { storm: true }), "Storm")).toBeUndefined();
  });

  test("file mode re-applies only when the set of holding rows moves", () => {
    expect(loreWhileMoved(loaded, { storm: false }, { storm: true })).toBe(true);
    expect(loreWhileMoved(loaded, { storm: true }, { storm: true, mood: "calm" })).toBe(false);
    expect(loreWhileMoved(loaded, { mood: "calm" }, { mood: "tense" })).toBe(true);
    expect(loreWhileMoved(story({ lore_while: undefined }), {}, { storm: true })).toBe(false);
  });
});

type Turn = Array<{ q: string; v: boolean | string }>;

const rng = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
};

const engineFor = (loaded: NormalizedStory) => {
  const engine = new StoryEngine({ now: () => 0 });
  engine.loadStory(loaded);
  return engine;
};

const play = (engine: StoryEngine, turns: Turn[], from: number) => {
  turns.forEach((deltas, index) => {
    const message = (from + index + 1) * 2;
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, turnRange: { from: message - 1, to: message }, deltas: deltas.map((delta) => ({ ...delta, source: "extractor" as const })) });
    engine.commitBoundary({ lastMessageId: message, chatLength: message + 1 });
  });
};

const gateOf = (engine: StoryEngine, loaded: NormalizedStory) => {
  const state = engine.serialize();
  return [...planFor(loaded, state.blackboard.values, state.visitedPath)].map(([book, entry]) => [book, [...entry.entries]]);
};

describe("v3.0 64 F1 lore_while: rollback equals replay", () => {
  const loaded = story();
  const SEEDS = Array.from({ length: 40 }, (_, at) => at + 1);

  test.each(SEEDS)("seed %i: the plan after rollback then replay equals the straight run's, boundary by boundary", (seed) => {
    const next = rng(seed * 7919);
    const turns: Turn[] = Array.from({ length: 4 + (seed % 9) }, () => [
      ...(next() < 0.6 ? [{ q: "storm", v: next() < 0.5 }] : []),
      ...(next() < 0.3 ? [{ q: "mood", v: next() < 0.5 ? "calm" : "tense" }] : []),
    ]);
    const straight = engineFor(loaded);
    const perBoundary: unknown[] = [];
    turns.forEach((turn, index) => {
      play(straight, [turn], index);
      perBoundary.push(gateOf(straight, loaded));
    });
    const replayed = engineFor(loaded);
    play(replayed, turns, 0);
    const message = 2 * (1 + Math.floor(next() * turns.length));
    const moved = replayed.stateLog.some((entry) => entry.context.lastMessageId >= message && loreWhileMoved(loaded, entry.before.blackboard.values, entry.after.blackboard.values));
    if (moved) expect(replayed.shouldRollbackFromMessage(message)).toBe(true);
    if (replayed.shouldRollbackFromMessage(message)) {
      const boundary = replayed.boundaryBeforeMessage(message);
      expect(boundary).not.toBeNull();
      expect(replayed.rollbackTo(boundary ?? 0).ok).toBe(true);
      const restored = replayed.serialize().boundary;
      expect(gateOf(replayed, loaded)).toEqual(restored === 0 ? gateOf(engineFor(loaded), loaded) : perBoundary[restored - 1]);
      play(replayed, turns.slice(restored), restored);
    }
    expect(gateOf(replayed, loaded)).toEqual(gateOf(straight, loaded));
  });
});
