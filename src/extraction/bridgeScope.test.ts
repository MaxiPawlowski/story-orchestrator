import { parseStoryOrThrow } from "@engine/index";
import { bridgeScope } from "./bridgeScope";
import { deriveScope } from "./scope";

const story = parseStoryOrThrow({
  title: "Bridge scope", description: "d", roster: [],
  qualities: [
    { key: "reached_mill", type: "bool", source: "extractor", rubric: "Has the party reached the mill?" },
    { key: "miller_trust", type: "int", source: "extractor", rubric: "How far does the miller trust the party?" },
    { key: "location", type: "enum", source: "extractor", values: ["road", "mill"], rubric: "Where is the party?" },
    { key: "found_ledger", type: "bool", source: "extractor", rubric: "Has the party found the ledger?" },
  ],
  checkpoints: [
    { id: "road", name: "Road", type: "anchor", start: true, objective: "o", state_snapshot: { location: "road" } },
    { id: "mill", name: "Mill", type: "anchor", objective: "o" },
    { id: "loft", name: "Loft", type: "anchor", objective: "o" },
  ],
  transitions: [
    { from: "road", to: "mill", priority: 0, gate: { q: "reached_mill", op: "==", v: true } },
    { from: "mill", to: "loft", priority: 0, gate: { q: "miller_trust", op: ">=", v: 2 } },
  ],
});

const blackboard = { values: {}, versions: {}, latched: {} };
const keys = (entries: { key: string }[]) => entries.map((entry) => entry.key).sort();

describe("v3.0 75 B: the supersession bridge never reads what moves the story", () => {
  it("leaves out the active checkpoint's exit gate keys and the party's place", () => {
    const full = keys(deriveScope(story, "road", blackboard));
    expect(full).toEqual(expect.arrayContaining(["reached_mill", "location"]));
    const bridged = keys(bridgeScope(story, { activeCheckpointId: "road", blackboard }));
    expect(bridged).not.toContain("reached_mill");
    expect(bridged).not.toContain("location");
    expect(bridged).toEqual(full.filter((key) => key !== "reached_mill" && key !== "location"));
    expect(bridged).toContain("miller_trust");
  });

  it("leaves out a key a generated beat at this checkpoint gates on", () => {
    const sources = [{ checkpointId: "road", gate: { q: "found_ledger", op: "==" as const, v: true } }];
    expect(keys(deriveScope(story, "road", blackboard, sources))).toContain("found_ledger");
    expect(keys(bridgeScope(story, { activeCheckpointId: "road", blackboard }, sources))).not.toContain("found_ledger");
  });

  it("control: a gate source of another checkpoint is not held", () => {
    const sources = [{ checkpointId: "mill", gate: { q: "found_ledger", op: "==" as const, v: true } }];
    const full = keys(deriveScope(story, "road", blackboard, sources));
    expect(keys(bridgeScope(story, { activeCheckpointId: "road", blackboard }, sources))).toEqual(full.filter((key) => key !== "reached_mill" && key !== "location"));
  });
});
