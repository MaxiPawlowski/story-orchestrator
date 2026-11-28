import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beatSameHolds, buildBeatSameRequest, clipAround, readBeatSame } from "./beat";
import { chooseBeatThreshold, scoreBeatSame, type BeatSameCase, type BeatSameFloors } from "./beatCalibration";
import { BEAT_SAME_P } from "./policy";
import { quantile } from "./stats";
import { validateJudgeRequest } from "./questions";
import type { JudgeAnswer } from "./types";

const fixture = JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/judge/beat-same.json"), "utf8")) as { floors: BeatSameFloors; rows: BeatSameCase[] };
type Call = { state: unknown; questions: unknown; answers: Record<string, JudgeAnswer>; latencyMs: number };
const replay = (run: string) => {
  const golden = JSON.parse(readFileSync(join(process.cwd(), `test/goldens/judge/beat-same.${run}.json`), "utf8")) as { calls: Call[] };
  const byRequest = new Map(golden.calls.map((call) => [JSON.stringify([call.state, call.questions]), call]));
  const calls = fixture.rows.map((row) => {
    const request = buildBeatSameRequest(row.input);
    return [row.id, byRequest.get(JSON.stringify([request.state, request.questions])) ?? null] as const;
  });
  return { reads: new Map(calls.map(([id, call]) => [id, call ? readBeatSame(call.answers) : null])), latencies: calls.flatMap(([, call]) => (call ? [call.latencyMs] : [])) };
};
const dev = fixture.rows.filter((row) => row.split === "dev");
const heldout = fixture.rows.filter((row) => row.split === "heldout");

describe("v3.0 67 2.1: beatSame judge question", () => {
  it("asks one choice over the feeling and both sides, clipping each message around its quote", () => {
    const text = `${"a".repeat(700)} the quote ${"b".repeat(700)}`;
    const request = buildBeatSameRequest({ feeling: "How much Mara feels trust toward the player", earlier: { message: 3, quote: "the quote", text }, later: { message: 9, quote: "she smiles", text: "she smiles" } });
    expect(Object.keys(request.questions)).toEqual(["event"]);
    expect(validateJudgeRequest(request)).toEqual([]);
    const earlier = (request.state as { earlier: { text: string } }).earlier.text;
    expect(earlier).toContain("the quote");
    expect(earlier.length).toBeLessThanOrEqual(602);
    expect(clipAround("short", "short")).toBe("short");
  });

  it("reads the same-event probability and holds only at the threshold", () => {
    expect(readBeatSame({ event: { type: "choice", choice: "new_event", confidence: 0.9, probabilities: { same_event: 0.05, new_event: 0.9, unclear: 0.05 } } })).toBe(0.05);
    expect(readBeatSame({})).toBeNull();
    expect([beatSameHolds(BEAT_SAME_P), beatSameHolds(BEAT_SAME_P - 0.01), beatSameHolds(null)]).toEqual([true, false, false]);
  });

  it.each(["run1", "run2"])("%s: every row answered; the shipped threshold (picked on the pooled dev rows) holds no new dev event; held-out clears the predeclared floors", (run) => {
    const { reads, latencies } = replay(run);
    expect(fixture.rows.filter((row) => typeof reads.get(row.id) !== "number").map((row) => row.id)).toEqual([]);
    expect(scoreBeatSame(dev, reads, BEAT_SAME_P)).toMatchObject({ sameCaught: 22, sameTotal: 22, newHeld: 0 });
    expect(chooseBeatThreshold(dev, reads, fixture.floors.newHeldMax)).toBeGreaterThanOrEqual(BEAT_SAME_P);
    const score = scoreBeatSame(heldout, reads, BEAT_SAME_P);
    expect(score.sameRecall).toBeGreaterThanOrEqual(fixture.floors.sameRecall);
    expect(score.newHeldRate).toBeLessThanOrEqual(fixture.floors.newHeldMax);
    expect(score).toMatchObject({ sameCaught: 17, sameTotal: 18, newHeld: 0, newTotal: 21 });
    expect(quantile(latencies, 0.95) ?? Infinity).toBeLessThanOrEqual(fixture.floors.p95Ms);
  });
});
