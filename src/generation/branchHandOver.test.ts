import { evaluateGate, type GateNode } from "@engine/index";
import { handOverGate, mergeExpansions } from "@generation/merge";

const raw = (stubId: string, snapshot: Record<string, string> | null) => ({
  id: "hand-over",
  title: "Hand over",
  description: "A quay, a cellar and a mill.",
  roster: [],
  living: { premise: "A smuggler's quay where the mill hides the stores.", authored_until: "mill", autonomy: "suggest" },
  qualities: [
    { key: "location", type: "enum", source: "extractor", values: ["quay", "cellar", "mill"], rubric: "Where is the party?" },
    { key: "hatch_found", type: "bool", source: "extractor", latching: true, rubric: "Has the party found the cellar hatch?" },
    { key: "stores_found", type: "bool", source: "extractor", rubric: "Has the party found the hidden stores?" },
  ],
  checkpoints: [
    { id: "quay", name: "Quay", objective: "Search the quay.", type: "anchor", start: true },
    { id: stubId, name: "Toward the mill", objective: "Reach the mill by the cellars.", type: "intermediate" },
    { id: "mill", name: "Mill", objective: "Find the stores.", type: "anchor", ...(snapshot ? { state_snapshot: snapshot } : {}) },
  ],
  transitions: [
    { from: "quay", to: stubId, priority: 1, gate: { q: "hatch_found", op: "==", v: true } },
    { from: stubId, to: "mill", priority: 1, gate: { q: "progress_toward_mill", op: ">=", v: 1 } },
    { from: "quay", to: "mill", priority: 2, gate: { q: "stores_found", op: "==", v: true } },
  ],
});

const entry = (stubId: string) => ({
  status: "inserted", sourceCheckpointId: "quay", stubId, targetAnchorId: "mill",
  beats: [{ id: "0", title: "The Cellars", objective: "Cross the flooded cellars.", guidance: "Let the player pick the way.", tension_target: "tense",
    outcomes: [{ id: "0:0", label: "out", gate: { q: "stores_found", op: "==", v: true }, progress: { anchor: "mill", amount: 1 } }] }],
});

const handOver = (stubId: string, snapshot: Record<string, string> | null): GateNode => {
  const merged = mergeExpansions(raw(stubId, snapshot), { bridge: entry(stubId) } as never);
  const edge = (merged.outgoingByCheckpoint[`gen_${stubId}_1`] ?? []).find((transition) => transition.priority === 0 && transition.to === "mill");
  if (!edge) throw new Error("no hand-over edge");
  return edge.gate;
};

const holds = (gate: GateNode, values: Record<string, unknown>) => evaluateGate(gate, { get: (key: string) => values[key] as never });

describe("v3.0 75 B: a branch bridge hands over to its anchor only once the party is there, or late", () => {
  it("2 turns away from the anchor's place do not hand over; 2 turns there or 6 anywhere do", () => {
    const gate = handOver("liv_b1_way", { location: "mill" });
    expect(holds(gate, { player_turns_in_checkpoint: 2, location: "cellar" })).toBe(false);
    expect(holds(gate, { player_turns_in_checkpoint: 2, location: "mill" })).toBe(true);
    expect(holds(gate, { player_turns_in_checkpoint: 5, location: "cellar" })).toBe(false);
    expect(holds(gate, { player_turns_in_checkpoint: 6, location: "cellar" })).toBe(true);
  });

  it("control: a director way stub, or an anchor with no listed place, keeps the plain 2-turn hand-over", () => {
    expect(handOver("liv_1_way", { location: "mill" })).toEqual({ q: "player_turns_in_checkpoint", op: ">=", v: 2 });
    expect(handOver("liv_b1_way", null)).toEqual({ q: "player_turns_in_checkpoint", op: ">=", v: 2 });
    expect(handOverGate(raw("liv_b1_way", { location: "attic" }) as never, { stubId: "liv_b1_way", targetAnchorId: "mill" })).toEqual({ q: "player_turns_in_checkpoint", op: ">=", v: 2 });
  });
});
