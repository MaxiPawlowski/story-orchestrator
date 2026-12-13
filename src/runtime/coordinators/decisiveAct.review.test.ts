import { DECISIVE_ACT_LINE, decisiveActFor, parseStory, parseStoryOrThrow, type EngineState, type NormalizedStory } from "@engine/index";
import { INJECTION_REGISTRY } from "@constants/injectionRegistry";
import { decisiveAimLine, renderInnerBeatPrompt } from "@memory/innerBeat";
import { emptyLabels } from "@utils/emptyLabels";
import type { PromptHost } from "../hostPorts";
import type { TensionRuntimeState } from "../types";
import { PacingCoordinator } from "./pacingCoordinator";

const KEY = INJECTION_REGISTRY.checkpointGuidance.key;

const raw = (beat: Record<string, unknown>, exit: Record<string, unknown> = {}) => ({
  id: "duel", title: "Duel", description: "",
  qualities: [{ key: "won", type: "bool", source: "extractor", rubric: "Was the duel won?" }],
  checkpoints: [
    { id: "yard", name: "Yard", objective: "The champion steps forward.", type: "anchor", start: true, guidance: "Keep it tight.", ...beat },
    { id: "after", name: "After", objective: "The crowd reacts.", type: "anchor" },
  ],
  transitions: [{ from: "yard", to: "after", priority: 1, gate: { q: "won", op: "==", v: true }, ...exit }],
  roster: [],
});

const state: EngineState = {
  blackboard: { values: {}, versions: {}, latched: {} } as unknown as EngineState["blackboard"],
  activeCheckpointId: "yard", visitedAnchors: ["yard"], visitedPath: ["yard"], boundary: 3, checkpointStartedBoundary: 0,
  checkpointStartedAt: 0, checkpointStartedMessageId: 0, lastMessageId: 4, chatLength: 5,
};

const guidance = (built: NormalizedStory, on = true) => {
  const blocks = new Map<string, string>();
  const prompt = {
    setStoryExtensionPrompt: (key: string, value: string) => { blocks.set(key, value); },
    clearStoryExtensionPrompt: (key: string) => { blocks.delete(key); },
  } as unknown as PromptHost;
  let tension: TensionRuntimeState = { levels: [], smoothed: null, history: [] };
  const pacing = new PacingCoordinator({
    getStory: () => built, getState: () => state, getStateLog: () => [], getTensionTarget: () => undefined, getTension: () => tension,
    setTension: (next) => { tension = next; }, getPacing: () => ({ alpha: 0.5, shapeOverride: null, hintEnabled: false }),
    hosts: { prompt, chat: { chatRows: () => [] } }, decisiveAct: () => on,
  });
  pacing.updateSteering();
  return blocks.get(KEY) ?? "";
};

describe("v3.0 88 D1: the decisive act is the player's at a climax", () => {
  it("derives player at a critical or peak target or a beat with a check, any elsewhere; an authored value wins", () => {
    const at = (beat: Record<string, unknown>, exit: Record<string, unknown> = {}) => {
      const story = parseStoryOrThrow(raw(beat, exit));
      return decisiveActFor(story, story.checkpointById.yard);
    };
    expect(at({ tension_target: "peak" })).toBe("player");
    expect(at({ tension_target: "critical" })).toBe("player");
    expect(at({ tension_target: "tense" })).toBe("any");
    expect(decisiveActFor({ transitions: [{ from: "yard", check: { id: "c" } }] } as never, { id: "yard" } as never)).toBe("player");
    expect(decisiveActFor({ transitions: [] }, { id: "yard", checks: [{ id: "c" }] } as never)).toBe("player");
    expect(at({ tension_target: "peak", agency: { decisive_act: "any" } })).toBe("any");
    expect(at({ agency: { decisive_act: "player" } })).toBe("player");
  });

  it("the validator refuses a decisive_act other than player or any", () => {
    const parsed = parseStory(raw({ agency: { decisive_act: "companion" } }));
    expect(Array.isArray(parsed) && parsed.some((error) => error.path.endsWith("agency.decisive_act"))).toBe(true);
  });

  it("the guidance block carries the line at a player beat while the switch is on, never elsewhere", () => {
    const text = guidance(parseStoryOrThrow(raw({ tension_target: "peak" })));
    expect(text).toContain(DECISIVE_ACT_LINE);
    expect(emptyLabels(text)).toEqual([]);
    expect(guidance(parseStoryOrThrow(raw({ tension_target: "peak" })), false)).not.toContain(DECISIVE_ACT_LINE);
    expect(guidance(parseStoryOrThrow(raw({ tension_target: "stirring" })))).not.toContain(DECISIVE_ACT_LINE);
  });

  it("a companion's inner-beat task adds the line; the narrator's never does", () => {
    const base = { storyTitle: "Duel", memberName: "Arin", checkpointName: "Yard", objective: "o", agency: "a", steering: "", privateRows: "", window: [] };
    expect(renderInnerBeatPrompt({ ...base, decisive: true })).toContain(decisiveAimLine("Arin"));
    expect(renderInnerBeatPrompt(base)).not.toContain(decisiveAimLine("Arin"));
    expect(renderInnerBeatPrompt({ ...base, narrator: true, decisive: true })).not.toContain(decisiveAimLine("Arin"));
  });
});
