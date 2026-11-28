import { judgeGolden, readJudgeJson } from "../../../test/support/judgeGolden";
import { divergencePasses, divergenceRequest, readDivergenceFit, scoreDivergence, type DivergenceCase, type DivergenceFloors } from "./divergenceCalibration";

const fixture = readJudgeJson<{ floors: DivergenceFloors; rows: DivergenceCase[] }>("test/fixtures/judge/divergence.json");

describe("v3.0 67 2.5: divergence calibration on labelled windows", () => {
  it.each(["run1", "run2"])("%s clears the predeclared floors with the shipped thresholds", (run) => {
    const golden = judgeGolden(`divergence.${run}`);
    const reads = new Map(fixture.rows.map((row) => [row.id, readDivergenceFit(golden.answer(divergenceRequest(row)))]));
    const score = scoreDivergence(fixture.rows, reads, golden.latencies());
    process.stdout.write(`${run} ${JSON.stringify(score)}\n`);
    expect(score.unanswered).toBe(0);
    expect(divergencePasses(score, fixture.floors)).toBe(true);
    expect(score).toMatchObject({ singleBranchCount: 0, offScriptCounted: 16, offScriptTotal: 16, commits: 1, fit: 1, onScriptNoneAt06: 0 });
  });
});
