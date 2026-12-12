import { holdTarget, nearExits } from "./lookahead";
import { parseStoryOrThrow } from "./validate";

const story = (extra: { checkpoints?: Record<string, unknown>[]; transitions?: Record<string, unknown>[] } = {}) => parseStoryOrThrow({
  id: "lookahead-probe",
  title: "Lookahead Probe",
  description: "Two exits from a road.",
  qualities: [
    { key: "location", type: "enum", values: ["road", "gate", "camp"], source: "extractor", rubric: "Where the party is.", evidence_from: "world" },
    { key: "hailed_guard", type: "bool", source: "extractor", rubric: "Whether the party hailed the guard." },
    { key: "found_track", type: "bool", source: "extractor", rubric: "Whether the party found the track." },
    { key: "made_camp", type: "bool", source: "extractor", rubric: "Whether the party made camp." },
    { key: "player_turns_in_checkpoint", type: "int", source: "code", rubric: "Player turns here." },
  ],
  roster: [],
  checkpoints: [
    { id: "road", name: "Road", objective: "Travel.", type: "anchor", start: true },
    { id: "gate", name: "Gate", player_name: "The Old Gate", objective: "Talk your way in.", type: "anchor" },
    { id: "camp", name: "Camp", objective: "Rest.", type: "anchor" },
    ...(extra.checkpoints ?? []),
  ],
  transitions: extra.transitions ?? [
    { from: "road", to: "gate", priority: 2, gate: { all: [{ q: "hailed_guard", op: "==", v: true }, { q: "location", op: "==", v: "gate" }] } },
    { from: "road", to: "camp", priority: 1, gate: { all: [{ q: "found_track", op: "==", v: true }, { q: "made_camp", op: "==", v: true }, { q: "player_turns_in_checkpoint", op: ">=", v: 3 }] } },
  ],
});

describe("near exits (v3.0 88 B1)", () => {
  it("marks an exit near when one leaf is met and at most one extractor leaf is still open", () => {
    const exits = nearExits(story(), { hailed_guard: true, location: "road" }, { active: "road" });
    expect(exits.map((exit) => exit.to)).toEqual(["gate"]);
    expect(exits[0]).toMatchObject({ toName: "The Old Gate", reasons: ["leaves"], met: 1, urgent: false });
    expect(exits[0].unmet.map((leaf) => leaf.q)).toEqual(["location"]);
    expect(exits[0].party.map((leaf) => leaf.q)).toEqual(["location"]);
  });

  it("leaves dwell counters and code keys out of the count", () => {
    const exits = nearExits(story(), { found_track: true, player_turns_in_checkpoint: 0 }, { active: "road" });
    expect(exits.map((exit) => exit.to)).toEqual(["camp"]);
    expect(exits[0].unmet.map((leaf) => leaf.q)).toEqual(["made_camp"]);
    expect(exits[0].party).toEqual([]);
  });

  it("is not near with nothing met, or with two extractor leaves open", () => {
    expect(nearExits(story(), {}, { active: "road" })).toEqual([]);
    const wide = story({ transitions: [{ from: "road", to: "gate", priority: 1, gate: { all: [
      { q: "hailed_guard", op: "==", v: true }, { q: "found_track", op: "==", v: true }, { q: "made_camp", op: "==", v: true },
    ] } }, { from: "road", to: "camp", priority: 0, gate: { q: "made_camp", op: "==", v: true } }] });
    expect(nearExits(wide, { hailed_guard: true }, { active: "road" })).toEqual([]);
  });

  it("skips an exit whose gate already holds, unless the queue would fire it", () => {
    const values = { hailed_guard: true, location: "gate" };
    expect(nearExits(story(), values, { active: "road" })).toEqual([]);
    expect(nearExits(story(), values, { active: "road", pendingTo: "gate" })[0].reasons).toContain("pending");
  });

  it("adds the open stretch's arrival exit and a confident one-hop heading", () => {
    const stretch = story({
      checkpoints: [{ id: "wilds", name: "Wilds", objective: "", type: "intermediate", stretch: { mode: "open", arrive_when: { q: "location", op: "==", v: "gate" } } }],
      transitions: [
        { from: "road", to: "wilds", priority: 1, gate: { q: "made_camp", op: "==", v: true } },
        { from: "wilds", to: "gate", priority: 1, gate: { q: "location", op: "==", v: "gate" } },
      ],
    });
    expect(nearExits(stretch, {}, { active: "wilds" })[0]).toMatchObject({ to: "gate", reasons: ["stretch"] });
    expect(nearExits(stretch, {}, { active: "road", heading: [{ id: "wilds", p: 0.8, hops: 1 }], minHeadingP: 0.7 })[0].reasons).toEqual(["heading"]);
    expect(nearExits(stretch, {}, { active: "road", heading: [{ id: "wilds", p: 0.5, hops: 1 }], minHeadingP: 0.7 })).toEqual([]);
  });

  it("is derived from values alone, so a replay of the same values gives the same answer", () => {
    const values = { hailed_guard: true };
    expect(nearExits(story(), values, { active: "road" })).toEqual(nearExits(story(), { ...values }, { active: "road" }));
    expect(nearExits(null, values, { active: "road" })).toEqual([]);
    expect(nearExits(story(), values, { active: "missing" })).toEqual([]);
  });

  it("picks the first non-urgent named exit as the one to hold", () => {
    const urgent = story({ transitions: [
      { from: "road", to: "camp", priority: 2, urgent: true, gate: { all: [{ q: "found_track", op: "==", v: true }, { q: "made_camp", op: "==", v: true }] } },
      { from: "road", to: "gate", priority: 1, gate: { all: [{ q: "hailed_guard", op: "==", v: true }, { q: "location", op: "==", v: "gate" }] } },
    ] });
    const exits = nearExits(urgent, { found_track: true, hailed_guard: true }, { active: "road" });
    expect(exits.map((exit) => [exit.to, exit.urgent])).toEqual([["camp", true], ["gate", false]]);
    expect(holdTarget(exits)?.to).toBe("gate");
    expect(holdTarget([])).toBeNull();
  });
});
