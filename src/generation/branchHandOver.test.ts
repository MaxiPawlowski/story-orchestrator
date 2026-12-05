import { evaluateGate, type GateNode } from "@engine/index";
import { anchorEntryGate, handOverGate } from "@generation/handOver";
import { installHandOver, mergeExpansions } from "@generation/merge";

installHandOver(handOverGate);

type Options = { snapshot?: Record<string, string> | null; inbound?: boolean; ferry?: boolean };

const raw = (stubId: string, options: Options = {}) => {
  const { snapshot = { location: "mill" }, inbound = true, ferry = false } = options;
  return {
    id: "hand-over",
    title: "Hand over",
    description: "A quay, a cellar and a mill.",
    roster: [],
    living: { premise: "A smuggler's quay where the mill hides the stores.", authored_until: "mill", autonomy: "suggest" },
    qualities: [
      { key: "location", type: "enum", source: "extractor", values: ["quay", "cellar", "mill"], rubric: "Where is the party?" },
      { key: "hatch_found", type: "bool", source: "extractor", latching: true, rubric: "Has the party found the cellar hatch?" },
      { key: "stores_found", type: "bool", source: "extractor", rubric: "Has the party found the hidden stores?" },
      { key: "bell_quiet", type: "bool", source: "extractor", rubric: "Has the alarm bell stopped ringing?" },
      { key: "ferry_paid", type: "bool", source: "extractor", rubric: "Has the party paid the ferryman?" },
    ],
    checkpoints: [
      { id: "quay", name: "Quay", objective: "Search the quay.", type: "anchor", start: true },
      ...(ferry ? [{ id: "ferry", name: "Ferry", objective: "Cross the river.", type: "anchor" }] : []),
      { id: stubId, name: "Toward the mill", objective: "Reach the mill by the cellars.", type: "intermediate" },
      { id: "mill", name: "Mill", objective: "Find the stores.", type: "anchor", ...(snapshot ? { state_snapshot: snapshot } : {}) },
    ],
    transitions: [
      { from: "quay", to: stubId, priority: 1, gate: { q: "hatch_found", op: "==", v: true } },
      { from: stubId, to: "mill", priority: 1, gate: { q: "progress_toward_mill", op: ">=", v: 1 } },
      ...(inbound ? [{ from: "quay", to: "mill", priority: 2, gate: { q: "bell_quiet", op: "==", v: true } }] : []),
      ...(ferry ? [{ from: "quay", to: "ferry", priority: 3, gate: { q: "ferry_paid", op: "==", v: true } }, { from: "ferry", to: "mill", priority: 1, gate: { q: "ferry_paid", op: "==", v: true } }] : []),
    ],
  };
};

const entry = (stubId: string) => ({
  status: "inserted", sourceCheckpointId: "quay", stubId, targetAnchorId: "mill",
  beats: [{ id: "0", title: "The Cellars", objective: "Cross the flooded cellars.", guidance: "Let the player pick the way.", tension_target: "tense",
    outcomes: [{ id: "0:0", label: "out", gate: { q: "stores_found", op: "==", v: true }, progress: { anchor: "mill", amount: 1 } }] }],
});

const handOver = (stubId: string, options: Options = {}): GateNode => {
  const merged = mergeExpansions(raw(stubId, options), { bridge: entry(stubId) } as never);
  const edge = (merged.outgoingByCheckpoint[`gen_${stubId}_1`] ?? []).find((transition) => transition.priority === 0 && transition.to === "mill");
  if (!edge) throw new Error("no hand-over edge");
  return edge.gate;
};

const holds = (gate: GateNode, values: Record<string, unknown>) => evaluateGate(gate, { get: (key: string) => values[key] as never });

const TWO_TURNS = { q: "player_turns_in_checkpoint", op: ">=", v: 2 };

describe("v3.0 81.1: a branch bridge hands over to its anchor only once the party is there and the anchor's own way in holds, or late", () => {
  it("same place, situation not reached: 2 turns hold, the anchor's authored entry gate releases, 6 turns release anyway", () => {
    const gate = handOver("liv_b1_way");
    expect(holds(gate, { player_turns_in_checkpoint: 2, location: "mill" })).toBe(false);
    expect(holds(gate, { player_turns_in_checkpoint: 5, location: "mill", bell_quiet: false })).toBe(false);
    expect(holds(gate, { player_turns_in_checkpoint: 2, location: "mill", bell_quiet: true })).toBe(true);
    expect(holds(gate, { player_turns_in_checkpoint: 6, location: "mill" })).toBe(true);
  });

  it("elsewhere: the entry gate alone does not hand over before the late turn", () => {
    const gate = handOver("liv_b1_way");
    expect(holds(gate, { player_turns_in_checkpoint: 2, location: "cellar", bell_quiet: true })).toBe(false);
    expect(holds(gate, { player_turns_in_checkpoint: 6, location: "cellar" })).toBe(true);
  });

  it("an anchor with no listed place still waits for its entry gate", () => {
    const gate = handOver("liv_b1_way", { snapshot: null });
    expect(holds(gate, { player_turns_in_checkpoint: 3 })).toBe(false);
    expect(holds(gate, { player_turns_in_checkpoint: 2, bell_quiet: true })).toBe(true);
  });

  it("the entry gate is the one from the branch's own source; other authored ways in count only when the source has none", () => {
    expect(anchorEntryGate(raw("liv_b1_way", { ferry: true }) as never, { stubId: "liv_b1_way", targetAnchorId: "mill", sourceCheckpointId: "quay" }))
      .toEqual({ q: "bell_quiet", op: "==", v: true });
    expect(anchorEntryGate(raw("liv_b1_way", { ferry: true, inbound: false }) as never, { stubId: "liv_b1_way", targetAnchorId: "mill", sourceCheckpointId: "quay" }))
      .toEqual({ q: "ferry_paid", op: "==", v: true });
  });

  it("the entry gate's key reaches the bridge beat's reads", () => {
    const merged = mergeExpansions(raw("liv_b1_way"), { bridge: entry("liv_b1_way") } as never);
    const keys = JSON.stringify((merged.outgoingByCheckpoint.gen_liv_b1_way_1 ?? []).map((transition) => transition.gate));
    expect(keys).toContain("bell_quiet");
  });

  it("control: living and generated ways in never count as the anchor's entry", () => {
    expect(anchorEntryGate(raw("liv_b1_way", { inbound: false }) as never, { stubId: "liv_b1_way", targetAnchorId: "mill", sourceCheckpointId: "quay" })).toBeNull();
  });

  it("control: a director way stub, or a branch anchor with neither a listed place nor an authored way in, keeps the plain 2-turn hand-over", () => {
    expect(handOver("liv_1_way")).toEqual(TWO_TURNS);
    expect(handOver("liv_b1_way", { snapshot: null, inbound: false })).toEqual(TWO_TURNS);
    expect(handOverGate(raw("liv_b1_way", { snapshot: { location: "attic" }, inbound: false }) as never, { stubId: "liv_b1_way", targetAnchorId: "mill", sourceCheckpointId: "quay" })).toEqual(TWO_TURNS);
  });
});
