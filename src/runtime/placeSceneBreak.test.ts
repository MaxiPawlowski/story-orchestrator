import type { ParsedDelta } from "@extraction/index";
import { placeSceneBreak } from "./placeBreak";
import { steadyPlace, type PlaceTrack } from "./scenePlace";

const go = (v: string): ParsedDelta => ({ delta: { q: "location", v, source: "extractor" }, evidence: `to ${v}`, line: `DELTA q=location value="${v}"` });
const settled: PlaceTrack = { rows: [{ at: 10, value: "mill", by: "first" }] };

describe("v3.0 76.4: a move two reads agree on ends the scene where it was first seen", () => {
  it("reports where the held place was first read", () => {
    const first = steadyPlace({ track: settled, values: { location: "mill" }, deltas: [go("quarry")], at: 40, breakAt: null });
    expect(first.changed).toBeNull();
    const second = steadyPlace({ track: first.track, values: { location: "mill" }, deltas: [go("quarry")], at: 44, breakAt: null });
    expect(second.changed?.by).toBe("agree");
    expect(second.since).toBe(40);
    expect(placeSceneBreak(second, 11)).toEqual({ at: 40, reason: "location" });
  });

  it("gives no break for the first place, a read break, a held read or a move inside the summarized scene", () => {
    const first = steadyPlace({ track: undefined, values: {}, deltas: [go("quarry")], at: 3, breakAt: null });
    expect(placeSceneBreak(first, 0)).toBeNull();
    const broken = steadyPlace({ track: settled, values: { location: "mill" }, deltas: [go("quarry")], at: 40, breakAt: 38 });
    expect(broken.changed?.by).toBe("break");
    expect(placeSceneBreak(broken, 11)).toBeNull();
    const held = steadyPlace({ track: settled, values: { location: "mill" }, deltas: [go("quarry")], at: 40, breakAt: null });
    expect(placeSceneBreak(held, 11)).toBeNull();
    const second = steadyPlace({ track: held.track, values: { location: "mill" }, deltas: [go("quarry")], at: 44, breakAt: null });
    expect(placeSceneBreak(second, 40)).toBeNull();
  });

  it("forgets the first sighting when a read confirms the old place in between", () => {
    const held = steadyPlace({ track: settled, values: { location: "mill" }, deltas: [go("quarry")], at: 40, breakAt: null });
    const back = steadyPlace({ track: held.track, values: { location: "mill" }, deltas: [go("mill")], at: 42, breakAt: null });
    const again = steadyPlace({ track: back.track, values: { location: "mill" }, deltas: [go("quarry")], at: 46, breakAt: null });
    expect(again.changed).toBeNull();
    const agreed = steadyPlace({ track: again.track, values: { location: "mill" }, deltas: [go("quarry")], at: 50, breakAt: null });
    expect(placeSceneBreak(agreed, 11)).toEqual({ at: 46, reason: "location" });
  });
});
