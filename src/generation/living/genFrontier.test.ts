import { EXPANSION_CONTRACT, type ExpansionCacheEntry } from "@generation/types";
import { mergeExpansions, mergeExpansionsRaw } from "@generation/merge";
import { buildBranchOps, checkDirectorOps } from "./plan";
import type { DirectorDraft } from "./types";

const raw = {
  id: "gen-frontier",
  title: "Generated frontier",
  description: "A gatehouse whose way across is a generated chain.",
  roster: [],
  qualities: [
    { key: "gate_open", type: "bool", source: "extractor", latching: true, rubric: "Is the gatehouse gate open?" },
  ],
  checkpoints: [
    { id: "gatehouse", name: "Gatehouse", objective: "Talk the warden into opening the gate.", type: "anchor", start: true },
    { id: "crossing_stub", name: "Crossing", objective: "Generated crossing placeholder.", type: "intermediate" },
    { id: "courtyard", name: "Courtyard", objective: "Cross the courtyard.", type: "anchor", convergence_threshold: 1 },
  ],
  transitions: [
    { from: "gatehouse", to: "crossing_stub", priority: 1, gate: { q: "gate_open", op: "==", v: true } },
    { from: "crossing_stub", to: "courtyard", priority: 1, gate: { q: "progress_toward_courtyard", op: ">=", v: 1 } },
  ],
};

const chain = {
  key: "gatehouse->crossing_stub->courtyard", status: "inserted", contract: EXPANSION_CONTRACT, sourceCheckpointId: "gatehouse", stubId: "crossing_stub",
  targetAnchorId: "courtyard", basis: {}, blackboardVersionSum: 0,
  beats: [
    { id: "0", title: "Under the Arch", objective: "The party passes under the arch while the guards argue.", guidance: "Keep it moving.", tension_target: "stirring",
      outcomes: [{ id: "0:0", label: "through", gate: { q: "gate_open", op: "==", v: true }, deltas: [] }] },
  ],
  needsReview: false, verdicts: [], codeCheck: { ok: true, issues: [], progressTotal: 1 }, insertedCheckpointIds: [], lastError: null, attempts: 1, origin: "active", updatedAt: "t",
} as unknown as ExpansionCacheEntry;

const draft: DirectorDraft = {
  anchor: { name: "The Postern", objective: "A side door in the wall stands unbarred while the guards argue.", tension: "stirring", snapshot: {}, final: false },
  opensWhen: { kind: "new", key: "postern_found", rubric: "Has the party found the unbarred side door?" },
  newQualities: [],
  buildsOn: null,
  newChapter: false,
  reason: "a quieter way in",
};

describe("v3.0 86 H1: director ops from a generated checkpoint are checked against the played graph", () => {
  const entries = { [chain.key]: chain };
  const story = mergeExpansions(raw, entries);
  const frontierId = "gen_crossing_stub_1";
  const built = buildBranchOps(story, frontierId, "courtyard", "liv_b1", draft);
  const check = (base: Record<string, unknown>) => checkDirectorOps({ raw: base, story, frontierId, ops: built.ops, values: {}, latched: {}, convergeTo: "courtyard" });

  it("the merged story plays the generated checkpoint", () => {
    expect(story.checkpointById[frontierId]).toBeDefined();
    expect(built.issues).toEqual([]);
  });

  it("checked against the played raw (authored plus expansions) the branch passes", () => {
    const checked = check(mergeExpansionsRaw(raw, entries) as unknown as Record<string, unknown>);
    expect(checked.issues).toEqual([]);
    expect(checked.story?.outgoingByCheckpoint[frontierId]?.some((transition) => transition.to === "liv_b1_way")).toBe(true);
  });

  it("planted control: checked against the authored raw alone the same ops name an unknown checkpoint", () => {
    expect(check(raw).issues.join(" ")).toContain(`unknown checkpoint '${frontierId}'`);
  });
});
