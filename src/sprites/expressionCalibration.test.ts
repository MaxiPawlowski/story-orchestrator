import { buildExpressionRequest } from "./classify";
import { judgeGolden, readJudgeJson } from "../../test/support/judgeGolden";
import { expressionInput, scoreExpressions, type ExpressionCase, type ExpressionFloors } from "./expressionCalibration";

const fixture = readJudgeJson<{ floors: ExpressionFloors; rows: ExpressionCase[] }>("test/fixtures/judge/expressions.json");

describe("v3.0 67 2.5: sprite expressions calibration", () => {
  it.each([["run1", 96], ["run2", 98]])("%s clears the predeclared who and face floors", (run, face) => {
    const golden = judgeGolden(`expressions.${run}`);
    const answers = new Map(fixture.rows.map((row) => [row.id, golden.answer(buildExpressionRequest(expressionInput(row)))]));
    const score = scoreExpressions(fixture.rows, answers, golden.latencies());
    process.stdout.write(`${run} ${JSON.stringify(score)}\n`);
    expect(score.unanswered).toBe(0);
    expect(score).toMatchObject({ who: 74, whoTotal: 74, face, faceTotal: 98 });
    expect(score.whoRate).toBeGreaterThanOrEqual(fixture.floors.whoMin);
    expect(score.faceRate).toBeGreaterThanOrEqual(fixture.floors.faceMin);
    expect(score.p95Ms ?? Infinity).toBeLessThanOrEqual(fixture.floors.p95Ms);
  });
});
