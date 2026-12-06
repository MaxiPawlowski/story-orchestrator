import { parseStoryOrThrow, type EngineState } from "@engine/index";
import { PACING_HINT_EXTENSION_KEY } from "@constants/defaults";
import type { PromptHost } from "../hostPorts";
import type { TensionRuntimeState } from "../types";
import { loadTrialsKit } from "../trialsPort";
import { PacingCoordinator } from "./pacingCoordinator";

const story = parseStoryOrThrow({
  id: "siege", title: "Siege", description: "One long peak beat.",
  qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
  checkpoints: [
    { id: "a", name: "A", objective: "Hold the wall.", type: "anchor", start: true, tension_target: "peak" },
    { id: "b", name: "B", objective: "Dawn.", type: "anchor" },
  ],
  transitions: [{ from: "a", to: "b", priority: 1, gate: { q: "done", op: "==", v: true } }],
  roster: [],
});

const harness = (on: boolean, readings: number) => {
  const hints: string[] = [];
  const prompt = {
    setStoryExtensionPrompt: (key: string, text: string) => { if (key === PACING_HINT_EXTENSION_KEY) hints.push(text); },
    clearStoryExtensionPrompt: () => undefined,
  } as unknown as PromptHost;
  const tension: TensionRuntimeState = {
    levels: [], smoothed: 0.75, history: Array.from({ length: readings }, (_, index) => ({ messageId: 4 + index * 2, level: "critical" as const, smoothed: 0.75 })),
  };
  const pacing = new PacingCoordinator({
    getStory: () => story,
    getState: () => ({ activeCheckpointId: "a", checkpointStartedMessageId: 1, visitedPath: ["a"], visitedAnchors: ["a"] } as unknown as EngineState),
    getStateLog: () => [],
    getTensionTarget: () => "peak",
    getTension: () => tension,
    setTension: () => undefined,
    getPacing: () => ({ alpha: 0.3, shapeOverride: null, hintEnabled: true }),
    hosts: { prompt },
    holdStepDown: () => on,
  });
  pacing.updateSteering();
  return hints.at(-1) ?? "";
};

describe("plan 81.7: pacing.holdStepDown in the reply prompt", () => {
  beforeAll(async () => { await loadTrialsKit(); });

  it("off (the default): every reply restates the peak, however long the hold", () => {
    expect(harness(false, 20)).toContain("keep the tension near peak");
  });

  it("on: the sixth reading near the target drops the level from the note", () => {
    expect(harness(true, 5)).toContain("keep the tension near peak");
    const stepped = harness(true, 6);
    expect(stepped).not.toContain("near peak");
    expect(stepped).toContain("held this pressure for a while");
  });
});
