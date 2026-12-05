import { parseStoryOrThrow } from "@engine/validate";
import { branchTarget } from "./divergence";

const story = parseStoryOrThrow({
  id: "branch-source",
  title: "Branch source",
  description: "A yard, a stair and a cellar.",
  roster: [],
  qualities: [
    { key: "door_open", type: "bool", source: "extractor", rubric: "Is the cellar door open?" },
    { key: "lamp_lit", type: "bool", source: "extractor", rubric: "Is the lamp lit?" },
  ],
  checkpoints: [
    { id: "yard", name: "Yard", objective: "Find the cellar.", type: "anchor", start: true },
    { id: "gen_stair_1", name: "Stair", objective: "Go down the stair.", type: "intermediate" },
    { id: "cellar", name: "Cellar", objective: "Light the cellar.", type: "anchor" },
    { id: "loft", name: "Loft", objective: "Rest.", type: "anchor" },
  ],
  transitions: [
    { from: "yard", to: "gen_stair_1", priority: 1, gate: { q: "door_open", op: "==", v: true } },
    { from: "gen_stair_1", to: "cellar", priority: 1, gate: { q: "lamp_lit", op: "==", v: true } },
    { from: "cellar", to: "loft", priority: 1, gate: { q: "lamp_lit", op: "==", v: false } },
  ],
});

describe("v3.0 75 B: no branch is drafted from a generated beat", () => {
  it("a generated beat has no branch target, so prefetch and divergence never draft from it", () => {
    expect(branchTarget(story, "gen_stair_1")).toBeNull();
  });

  it("an authored checkpoint still finds the anchor beyond a generated beat", () => {
    expect(branchTarget(story, "yard")).toBe("cellar");
    expect(branchTarget(story, "cellar")).toBe("loft");
  });
});
