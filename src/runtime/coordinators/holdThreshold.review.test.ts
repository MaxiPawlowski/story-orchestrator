import { nearExits, parseStoryOrThrow, type EngineState, type NormalizedStory } from "@engine/index";
import { INJECTION_REGISTRY } from "@constants/injectionRegistry";
import { GUIDANCE_PREAMBLE, holdThresholdLine } from "@pacing/guidance";
import { emptyLabels } from "@utils/emptyLabels";
import type { PromptHost } from "../hostPorts";
import type { TensionRuntimeState } from "../types";
import { PacingCoordinator } from "./pacingCoordinator";

const KEY = INJECTION_REGISTRY.checkpointGuidance.key;

const story = (urgent = false, stretch = false): NormalizedStory => parseStoryOrThrow({
  id: "hold", title: "Hold", description: "",
  qualities: [
    { key: "location", type: "enum", values: ["road", "gate"], source: "extractor", rubric: "Where the party is.", evidence_from: "world" },
    { key: "hailed_guard", type: "bool", source: "extractor", rubric: "The party hailed the guard." },
  ],
  checkpoints: [
    { id: "road", name: "Road", objective: "Travel.", type: stretch ? "intermediate" : "anchor", start: true,
      ...(stretch ? { stretch: { mode: "open", arrive_when: { q: "location", op: "==", v: "gate" } } } : {}) },
    { id: "gate", name: "gate-internal", player_name: "The Old Gate", objective: "The guard lets them in only if they bribe him.", type: "anchor" },
  ],
  transitions: [{ from: "road", to: "gate", priority: 1, ...(urgent ? { urgent: true } : {}),
    gate: stretch ? { q: "location", op: "==", v: "gate" } : { all: [{ q: "hailed_guard", op: "==", v: true }, { q: "location", op: "==", v: "gate" }] } }],
  roster: [],
});

const state = (values: Record<string, unknown>): EngineState => ({
  blackboard: { values, versions: {}, latched: {} } as unknown as EngineState["blackboard"],
  activeCheckpointId: "road", visitedAnchors: ["road"], visitedPath: ["road"], boundary: 3, checkpointStartedBoundary: 0,
  checkpointStartedAt: 0, checkpointStartedMessageId: 0, lastMessageId: 4, chatLength: 5,
});

const guidance = (built: NormalizedStory, values: Record<string, unknown>, opts: { on?: boolean; safe?: (text: string) => boolean } = {}) => {
  const blocks = new Map<string, string>();
  const prompt = {
    setStoryExtensionPrompt: (key: string, value: string) => { blocks.set(key, value); },
    clearStoryExtensionPrompt: (key: string) => { blocks.delete(key); },
  } as unknown as PromptHost;
  let tension: TensionRuntimeState = { levels: [], smoothed: null, history: [] };
  const current = state(values);
  const pacing = new PacingCoordinator({
    getStory: () => built,
    getState: () => current,
    getStateLog: () => [],
    getTensionTarget: () => undefined,
    getTension: () => tension,
    setTension: (next) => { tension = next; },
    getPacing: () => ({ alpha: 0.5, shapeOverride: null, hintEnabled: false }),
    hosts: { prompt, chat: { chatRows: () => [] } },
    holdThreshold: () => opts.on ?? true,
    leadSafe: opts.safe,
    nearExits: () => nearExits(built, current.blackboard.values, { active: current.activeCheckpointId }),
  });
  pacing.updateSteering();
  return blocks.get(KEY) ?? "";
};

describe("v3.0 88 B3: hold the next scene's threshold", () => {
  it("names the target scene by its public name while an exit is near, never its id or objective", () => {
    const text = guidance(story(), { hailed_guard: true, location: "road" });
    expect(text).toContain(GUIDANCE_PREAMBLE);
    expect(text).toContain(holdThresholdLine("The Old Gate"));
    expect(text).not.toContain("gate-internal");
    expect(text).not.toContain("bribe");
    expect(emptyLabels(text)).toEqual([]);
  });

  it("adds nothing when no exit is near, the switch is off, or the exit is urgent", () => {
    expect(guidance(story(), {})).not.toContain("The Old Gate");
    expect(guidance(story(), { hailed_guard: true }, { on: false })).not.toContain("The Old Gate");
    expect(guidance(story(true), { hailed_guard: true })).not.toContain("The Old Gate");
  });

  it("drops the line when the name fails the stuck-lead safety filter (unknown entity or held secret)", () => {
    expect(guidance(story(), { hailed_guard: true }, { safe: (text) => !text.includes("Old Gate") })).not.toContain("The Old Gate");
  });

  it("leaves an open stretch's arrival to its pull line", () => {
    expect(guidance(story(false, true), {})).not.toContain(holdThresholdLine("The Old Gate"));
  });
});
