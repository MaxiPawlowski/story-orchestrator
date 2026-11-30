import { codexEntryKey } from "@engine/index";
import type { ParsedDelta } from "@extraction/index";
import {
  PLACE_HELD, SCENE_BREAK_RECENT, awayLine, checkpointAway, checkpointAwayLine, currentPlaceLine, nearPlaces, placeNamer, placeNow,
  rollbackPlaces, sanitizePlaces, sceneBreakRefusal, scenePlaceLine, steadyPlace, summaryRange, unlistedAt, unlistedKey, type PlaceTrack,
} from "./scenePlace";
import { DEFAULT_AGENCY } from "@engine/index";
import { GUIDANCE_PREAMBLE, composeGuidanceBlock } from "@pacing/guidance";
import { HistoryNoteCache, noteBetween } from "./historyNotes";
import { sanitizeExtraction } from "./extras";
import type { RuntimeExtras } from "./types";
import { groundingStory, playGrounding } from "../../test/support/groundingStory";

const plain = (text: string) => text;
const seen = { [codexEntryKey("places", "harbor")]: 1 };
const go = (v: string): ParsedDelta => ({ delta: { q: "location", v, source: "extractor" }, evidence: `to ${v}`, line: `DELTA q=location value="${v}"` });
const other = (q: string, v: unknown): ParsedDelta => ({ delta: { q, v: v as never, source: "extractor" }, evidence: "x" });

const read = (track: PlaceTrack | undefined, board: string | undefined, deltas: ParsedDelta[], at: number, breakAt: number | null = null, unlisted: string | null = null) =>
  steadyPlace({ track, values: board ? { location: board } : {}, deltas, at, breakAt, unlisted });

const story = groundingStory({
  checkpoints: [
    { id: "start", name: "Start", player_name: "Arrival", type: "intermediate", start: true, objective: "Arrive.", state_snapshot: { location: "harbor" } },
    { id: "end", name: "End", player_name: "Away", type: "anchor", objective: "Leave." },
  ],
  transitions: [{ from: "start", to: "end", priority: 0, gate: { all: [{ q: "found_crypt", op: "==", v: true }, { q: "location", op: "==", v: "crypt" }] } }],
});

describe("v3.0 74 C-scene: a scene break must be fresh", () => {
  test("a reconcile read reporting a break far back in its window is refused", () => {
    expect(sceneBreakRefusal({ at: 40, reason: "location" }, 10, 160)).toBe("scene break older than the newest messages");
  });

  test("a break at or before the last summary end is refused, a recent one after it is taken", () => {
    expect(sceneBreakRefusal({ at: 10, reason: "location" }, 10, 12)).toBe("scene break inside the last summarized scene");
    expect(sceneBreakRefusal({ at: 9, reason: "time_skip" }, 10, 12)).toBe("scene break inside the last summarized scene");
    expect(sceneBreakRefusal({ at: 12, reason: "location" }, 10, 12)).toBeNull();
    expect(sceneBreakRefusal({ at: 12 - SCENE_BREAK_RECENT + 1, reason: "divider" }, 0, 12)).toBeNull();
    expect(sceneBreakRefusal({ at: 13, reason: "location" }, 0, 12)).toBe("scene break after the newest message");
  });

  test("a memorize backlog window walks history: only the summary order applies", () => {
    expect(sceneBreakRefusal({ at: 20, reason: "location" }, 10, 60, true)).toBeNull();
    expect(sceneBreakRefusal({ at: 9, reason: "location" }, 10, 60, true)).toBe("scene break inside the last summarized scene");
  });

  test("the summary covers the scene that ended, not the message that opens the next one", () => {
    expect(summaryRange(10, { at: 15, reason: "location" })).toEqual({ from: 10, to: 14 });
    expect(summaryRange(15, { at: 15, reason: "location" })).toBeNull();
  });
});

describe("v3.0 74 C-scene: the location moves only on agreement or a break", () => {
  test("the first place a story learns is taken at once", () => {
    const out = read(undefined, undefined, [go("harbor")], 3);
    expect(out.deltas.map((entry) => entry.delta.v)).toEqual(["harbor"]);
    expect(out.track.rows).toEqual([{ at: 3, value: "harbor", by: "first" }]);
  });

  test("one read naming a new place is held; a second read naming the same place moves it", () => {
    const first = read({ rows: [{ at: 3, value: "harbor", by: "first" }] }, "harbor", [go("market"), other("met_wren", true)], 8);
    expect(first.deltas.map((entry) => entry.delta.q)).toEqual(["met_wren"]);
    expect(first.held.map((entry) => entry.delta.v)).toEqual(["market"]);
    expect(first.track.pending).toEqual({ at: 8, value: "market" });
    const second = read(first.track, "harbor", [go("market")], 10);
    expect(second.deltas.map((entry) => entry.delta.v)).toEqual(["market"]);
    expect(second.changed).toEqual({ at: 10, value: "market", by: "agree" });
    expect(second.track.pending).toBeUndefined();
  });

  test("flapping between two near values never moves the place", () => {
    let track: PlaceTrack = { rows: [{ at: 1, value: "harbor", by: "first" }] };
    const moved: string[] = [];
    ["market", "crypt", "market", "crypt"].forEach((value, index) => {
      const out = read(track, "harbor", [go(value)], 5 + index);
      track = out.track;
      if (out.changed) moved.push(out.changed.value);
    });
    expect(moved).toEqual([]);
  });

  test("a read confirming the current place clears a held change", () => {
    const held = read({ rows: [{ at: 1, value: "harbor", by: "first" }] }, "harbor", [go("market")], 4);
    expect(read(held.track, "harbor", [go("harbor")], 6).track.pending).toBeUndefined();
  });

  test("a confirmed break moves the place in one read, dated at the break", () => {
    const out = read({ rows: [{ at: 1, value: "harbor", by: "first" }] }, "harbor", [go("crypt")], 20, 18);
    expect(out.changed).toEqual({ at: 18, value: "crypt", by: "break" });
    expect(out.deltas).toHaveLength(1);
  });

  test("an unlisted place needs agreement too and never writes the blackboard", () => {
    const first = read({ rows: [{ at: 1, value: "harbor", by: "first" }] }, "harbor", [], 6, null, "Old Mill");
    expect(first.changed).toBeNull();
    const second = read(first.track, "harbor", [], 8, null, "old  mill");
    expect(second.deltas).toEqual([]);
    expect(second.changed).toMatchObject({ value: unlistedKey("Old Mill"), label: "old  mill", by: "agree" });
    expect(placeNow(second.track, { location: "harbor" })).toMatchObject({ value: unlistedKey("old mill"), left: { value: "harbor" } });
    expect(unlistedAt(second.track, 9)).toBe(true);
    expect(unlistedAt(second.track, 7)).toBe(false);
  });

  test("the held reason names the rule", () => {
    expect(PLACE_HELD).toMatch(/second read or a scene break/);
  });

  test("rollback drops rows and a pending change at or after the message", () => {
    const track: PlaceTrack = { rows: [{ at: 1, value: "harbor", by: "first" }, { at: 9, value: "market", by: "agree" }], pending: { at: 12, value: "crypt" } };
    expect(rollbackPlaces(track, 9)).toEqual({ rows: [{ at: 1, value: "harbor", by: "first" }] });
    expect(rollbackPlaces(track, 13)).toEqual(track);
  });

  test("a stored track survives sanitizing; junk is dropped", () => {
    expect(sanitizePlaces({ rows: [{ at: 1, value: "harbor", by: "first" }, { at: "x" }], pending: { at: 2, value: "market" } }))
      .toEqual({ rows: [{ at: 1, value: "harbor", by: "first" }], pending: { at: 2, value: "market" } });
    expect(sanitizePlaces(null)).toBeUndefined();
    const stored = { extraction: { audits: [], reconciliationEvents: [], judgedReads: [], lastReadBoundary: 0, places: { rows: [{ at: 1, value: "harbor", by: "first" }] } } };
    expect(sanitizeExtraction(stored as unknown as RuntimeExtras).places).toEqual({ rows: [{ at: 1, value: "harbor", by: "first" }] });
  });
});

describe("v3.0 74 C-scene: the current-place line", () => {
  const name = placeNamer(story, seen, plain);

  test("now X; just left Y, from the last confirmed change", () => {
    const track: PlaceTrack = { rows: [{ at: 1, value: "harbor", by: "first" }, { at: 30, value: "market", by: "break" }] };
    expect(scenePlaceLine(story, track, { ...seen, location: "market" }, plain, 34)).toBe("Where the scene is now: market; the party has just left The harbor.");
    expect(scenePlaceLine(story, track, { ...seen, location: "market" }, plain, 90)).toBe("Where the scene is now: market.");
  });

  test("an author write the track never saw still names the blackboard place", () => {
    const track: PlaceTrack = { rows: [{ at: 1, value: "harbor", by: "first" }] };
    expect(currentPlaceLine(placeNow(track, { location: "market" }), name, 5)).toBe("Where the scene is now: market; the party has just left The harbor.");
  });

  test("a place the codex still hides is not named", () => {
    expect(scenePlaceLine(story, { rows: [] }, { location: "crypt", found_crypt: false }, plain, 3)).toBeNull();
    expect(scenePlaceLine(story, { rows: [] }, { location: "crypt", [codexEntryKey("places", "crypt")]: 4 }, plain, 3)).toBe("Where the scene is now: The sealed crypt.");
    expect(scenePlaceLine(story, { rows: [] }, {}, plain, 3)).toBeNull();
  });

  test("the checkpoint's direction is demoted while the party is elsewhere", () => {
    const track: PlaceTrack = { rows: [{ at: 1, value: "harbor", by: "first" }, { at: 9, value: "market", by: "agree" }] };
    expect(checkpointAway(story, "start", placeNow(track, { location: "harbor" }), name)).toBeNull();
    const away = checkpointAway(story, "start", placeNow(track, { location: "market" }), name);
    expect(away).toEqual({ written: "The harbor", now: "market" });
    expect(awayLine(away!)).toMatch(/^Background only: this direction was written for The harbor, and the scene is now at market\./);
    expect(checkpointAwayLine(story, "end", track, { ...seen, location: "market" }, plain)).toBeNull();
    expect(checkpointAwayLine(story, "start", track, { location: "market" }, plain)).toBeNull();
  });

  test("the tracker asks only about places near the checkpoint and where the party is", () => {
    const track: PlaceTrack = { rows: [{ at: 1, value: "market", by: "first" }] };
    expect(nearPlaces(story, "start", ["end"], placeNow(track, { location: "market" })).sort()).toEqual(["crypt", "harbor", "market"]);
    expect(nearPlaces(story, "end", [], null)).toEqual([]);
  });
});

describe("v3.0 74 C-scene: stale direction and time stamps", () => {
  test("the background line sits right under the preamble, before the authored direction", () => {
    const block = composeGuidanceBlock(story.checkpointById.start, DEFAULT_AGENCY, false, null, null, null, null, "Background only: x.");
    expect(block).toBe(composeGuidanceBlock(story.checkpointById.start, DEFAULT_AGENCY));
    const directed = { ...story.checkpointById.start, guidance: "The harbor bells ring." };
    expect(composeGuidanceBlock(directed, DEFAULT_AGENCY, false, null, null, null, null, "Background only: x.").split("\n"))
      .toEqual([GUIDANCE_PREAMBLE, "Background only: x.", "The harbor bells ring."]);
  });

  test("a time note names no place while the confirmed place is unlisted", () => {
    const engine = playGrounding(story, [{ set: { location: "harbor" }, messageId: 1 }, { set: { story_time: 2 }, messageId: 5 }]);
    const shown = new HistoryNoteCache().read("chat", story, engine.stateLog, plain);
    const hidden = new HistoryNoteCache().read("chat", story, engine.stateLog, plain, (messageId) => messageId >= 6);
    expect(shown.get(6)).toBe("[Day 1, evening, The harbor]");
    expect(hidden.get(6)).toBe("[Day 1, evening]");
    expect(noteBetween(story, { location: "harbor" }, { location: "market" }, plain, true)).toBeNull();
  });
});
