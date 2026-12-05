import { parseStoryOrThrow } from "@engine/validate";
import { buildBranchOps, checkDirectorOps, gateImpossible } from "./plan";
import type { DirectorDraft } from "./types";

const raw = {
  id: "dwell-branch",
  title: "Dwell branch",
  description: "A gatehouse that holds the party a few turns.",
  roster: [],
  qualities: [
    { key: "gate_open", type: "bool", source: "extractor", rubric: "Is the gatehouse gate open?" },
  ],
  checkpoints: [
    { id: "gatehouse", name: "Gatehouse", objective: "Talk the warden into opening the gate.", type: "anchor", start: true, min_turns: 2 },
    { id: "courtyard", name: "Courtyard", objective: "Cross the courtyard.", type: "anchor" },
  ],
  transitions: [
    { from: "gatehouse", to: "courtyard", priority: 1, gate: { q: "gate_open", op: "==", v: true } },
  ],
};

const draft: DirectorDraft = {
  anchor: { name: "The Postern", objective: "A side door in the wall stands unbarred while the warden is busy.", tension: "stirring", snapshot: {}, final: false },
  opensWhen: { kind: "new", key: "postern_found", rubric: "Has the party found the unbarred side door?" },
  newQualities: [],
  buildsOn: null,
  newChapter: false,
  reason: "a quieter way in",
};

describe("v3.0 75 B: a branch from a checkpoint with min_turns is not refused for its dwell leaf", () => {
  const story = parseStoryOrThrow(raw);

  it("the turn counter only grows, so a >= or > leaf on it can open", () => {
    expect(gateImpossible({ q: "player_turns_in_checkpoint", op: ">=", v: 2 }, story, {}, {})).toBeNull();
    expect(gateImpossible({ q: "player_turns_in_checkpoint", op: ">", v: 1 }, story, {}, {})).toBeNull();
  });

  it("a turn counter that must stay low, or another code key, is still impossible", () => {
    expect(gateImpossible({ q: "player_turns_in_checkpoint", op: "<", v: 2 }, story, {}, {})).toContain("set in code");
    expect(gateImpossible({ q: "progress_toward_courtyard", op: ">=", v: 1 }, story, {}, {})).toContain("set in code");
  });

  it("the branch way in, which load gives the dwell leaf, passes the check", () => {
    const built = buildBranchOps(story, "gatehouse", "courtyard", "liv_b1", draft);
    expect(built.issues).toEqual([]);
    const checked = checkDirectorOps({ raw, story, frontierId: "gatehouse", ops: built.ops, values: {}, latched: {}, convergeTo: "courtyard" });
    expect(checked.issues.join(" ")).not.toContain("can never open");
    expect(checked.story?.outgoingByCheckpoint.gatehouse.some((transition) => transition.to === "liv_b1_way")).toBe(true);
  });
});
