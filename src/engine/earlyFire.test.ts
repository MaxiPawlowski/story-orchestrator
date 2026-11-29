import { earlyFireRate, earlyFireReasons, type AuditLeaf, type EarlyFireInput } from "@engine/index";

const leaf = (patch: Partial<AuditLeaf> = {}): AuditLeaf => ({ q: "seen", op: "==", v: true, value: true, source: "read", boundary: 9, since: 9, origin: "r1", reads: ["r1"], ...patch });
const input = (leaves: AuditLeaf[], patch: Partial<EarlyFireInput> = {}): EarlyFireInput => ({ boundary: 9, inCheckpoint: 6, pace: null, playerAct: false, leaves, ...patch });

describe("v3.0 73 W-D: early-fire reasons", () => {
  it("a single-leaf gate met by one read is the author's own trust, not an early fire", () => {
    expect(earlyFireReasons(input([leaf()]))).toEqual([]);
  });

  it("early-in-checkpoint counts the first boundaries unless min_turns or urgent paces the edge", () => {
    expect(earlyFireReasons(input([leaf()], { inCheckpoint: 2 }))).toEqual(["early-in-checkpoint"]);
    expect(earlyFireReasons(input([leaf()], { inCheckpoint: 3 }))).toEqual([]);
    expect(earlyFireReasons(input([leaf()], { inCheckpoint: 1, pace: "min-turns" }))).toEqual([]);
    expect(earlyFireReasons(input([leaf()], { inCheckpoint: 1, pace: "urgent" }))).toEqual([]);
  });

  it("single-read needs two or more evidence leaves, all fresh from one read in the firing boundary", () => {
    const pair = [leaf({ q: "a", player: true }), leaf({ q: "b" })];
    expect(earlyFireReasons(input(pair))).toEqual(["single-read"]);
    expect(earlyFireReasons(input([pair[0], leaf({ q: "b", origin: "r2", reads: ["r2"] })]))).toEqual([]);
    expect(earlyFireReasons(input([pair[0], leaf({ q: "b", since: 7, boundary: 7 })]))).toEqual([]);
    expect(earlyFireReasons(input([pair[0], leaf({ q: "b", reads: ["r1", "r2"] })]))).toEqual([]);
    expect(earlyFireReasons(input([...pair, leaf({ q: "turns", source: "code" })]))).toEqual(["single-read"]);
  });

  it("no-player-evidence only for a gate about a player act", () => {
    expect(earlyFireReasons(input([leaf()], { playerAct: true }))).toEqual(["no-player-evidence"]);
    expect(earlyFireReasons(input([leaf({ player: true })], { playerAct: true }))).toEqual([]);
    expect(earlyFireReasons(input([leaf({ source: "author", origin: undefined, reads: undefined })], { playerAct: true }))).toEqual([]);
  });

  it("roll-decided when a roll leaf stands beside no settled evidence leaf", () => {
    const roll = leaf({ q: "die", source: "roll", origin: undefined, reads: undefined });
    expect(earlyFireReasons(input([roll]))).toEqual(["roll-decided"]);
    expect(earlyFireReasons(input([roll, leaf()]))).toEqual(["roll-decided"]);
    expect(earlyFireReasons(input([roll, leaf({ since: 5 })]))).toEqual([]);
    expect(earlyFireReasons(input([roll, leaf({ since: null, boundary: null, source: "start" })]))).toEqual(["roll-decided"]);
    expect(earlyFireReasons(input([roll, leaf({ reads: ["r1", "r2"] })]))).toEqual([]);
    expect(earlyFireReasons(input([roll, leaf({ player: true })]))).toEqual([]);
  });

  it("the rate counts fired transitions with at least one reason, and each reason", () => {
    expect(earlyFireRate([{ early: [] }, { early: ["single-read", "roll-decided"] }, { early: ["roll-decided"] }])).toEqual({
      fired: 3, early: 2, reasons: { "early-in-checkpoint": 0, "single-read": 1, "no-player-evidence": 0, "roll-decided": 2 },
    });
  });
});
