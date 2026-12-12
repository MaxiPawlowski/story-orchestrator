import { approachLoreEffects, nearExits, parseStory, parseStoryOrThrow } from "@engine/index";
import { runDiagnostics } from "../studio/diagnostics";
import { applyScanGate, scanGatePlan, type ScanEntry } from "./scanGatePlan";
import { earnedSwitches, earnedSwitchesKey, setApproachLoreReader } from "./worldInfoGates";

const BOOK = "Lowmarsh";

const raw = (gateEffects: Record<string, unknown>) => ({
  id: "approach", title: "Approach", description: "",
  qualities: [
    { key: "location", type: "enum", values: ["road", "gate"], source: "extractor", rubric: "Where the party is.", evidence_from: "world" },
    { key: "hailed_guard", type: "bool", source: "extractor", rubric: "The party hailed the guard." },
  ],
  checkpoints: [
    { id: "road", name: "Road", objective: "Travel.", type: "anchor", start: true },
    { id: "gate", name: "Gate", objective: "Get in.", type: "anchor", effects: { world_info: { enable: [{ lorebook: BOOK, comments: ["Gate look", "Gate secret", "Guard only"] }] } }, ...gateEffects },
  ],
  transitions: [{ from: "road", to: "gate", priority: 1, gate: { all: [{ q: "hailed_guard", op: "==", v: true }, { q: "location", op: "==", v: "gate" }] } }],
  roster: [],
});

const entry = (comment: string, extra: Record<string, unknown> = {}): ScanEntry => ({ world: BOOK, uid: comment.length, comment, disable: true, ...extra });

describe("v3.0 88 B4: approach_lore", () => {
  afterEach(() => setApproachLoreReader(() => []));

  it("accepts refs the beat itself enables and refuses anything else", () => {
    const ok = parseStoryOrThrow(raw({ approach_lore: [{ lorebook: BOOK, comments: ["Gate look", "Guard only"] }] }));
    expect(ok.checkpointById.gate.approach_lore).toEqual([{ lorebook: BOOK, comments: ["Gate look", "Guard only"] }]);
    const outside = parseStory(raw({ approach_lore: [{ lorebook: BOOK, comments: ["Somewhere else"] }] }));
    expect(Array.isArray(outside) && outside.map((error) => error.path)).toEqual(["checkpoints.1.approach_lore"]);
    const shape = parseStory(raw({ approach_lore: { lorebook: BOOK } }));
    expect(Array.isArray(shape)).toBe(true);
    const empty = parseStory(raw({ approach_lore: [{ lorebook: BOOK }] }));
    expect(Array.isArray(empty)).toBe(true);
  });

  it("switches the listed entries on only while the beat is a near target", () => {
    const story = parseStoryOrThrow(raw({ approach_lore: [{ lorebook: BOOK, comments: ["Gate look", "Guard only"] }] }));
    const near = nearExits(story, { hailed_guard: true }, { active: "road" });
    expect(approachLoreEffects(story, near)).toEqual([{ enable: [{ lorebook: BOOK, comments: ["Gate look", "Guard only"] }] }]);
    expect(approachLoreEffects(story, nearExits(story, {}, { active: "road" }))).toEqual([]);
    setApproachLoreReader((read) => approachLoreEffects(read, near));
    const switches = earnedSwitches(story, {});
    expect(switches.approach).toHaveLength(1);
    expect(earnedSwitchesKey(switches)).not.toBe("");
    const arrays = [[entry("Gate look"), entry("Gate secret"), entry("Guard only", { characterFilter: { isExclude: false, names: ["Guard"], tags: [] } })]];
    applyScanGate(arrays, scanGatePlan([story], story, ["road"], switches), () => true);
    expect(arrays[0].map((row) => [row.comment, row.disable])).toEqual([["Gate look", false], ["Gate secret", true], ["Guard only", true]]);
  });

  it("leaves the scan gate as before without approach lore, and lets the path win over the character-filter rule", () => {
    const story = parseStoryOrThrow(raw({ approach_lore: [{ lorebook: BOOK, comments: ["Guard only"] }] }));
    expect(earnedSwitches(story, {})).toEqual({ consequences: [], earned: [] });
    setApproachLoreReader((read) => approachLoreEffects(read, nearExits(read, { hailed_guard: true }, { active: "road" })));
    const arrays = [[entry("Guard only", { characterFilter: { names: ["Guard"] } })]];
    applyScanGate(arrays, scanGatePlan([story], story, ["road", "gate"], earnedSwitches(story, {})), () => true);
    expect(arrays[0][0].disable).toBe(false);
  });

  it("flags an arrival anchor that switches lore on and lists no approach lore", () => {
    const codes = (patch: Record<string, unknown>) => runDiagnostics(raw(patch) as never).filter((row) => row.code === "arrival-without-approach-lore").map((row) => row.path);
    expect(codes({})).toEqual(["checkpoints.1.approach_lore"]);
    expect(codes({ approach_lore: [{ lorebook: BOOK, comments: ["Gate look"] }] })).toEqual([]);
    expect(codes({ effects: {} })).toEqual([]);
  });
});
