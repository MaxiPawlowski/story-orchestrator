import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { JudgeAnswer, JudgeRequest } from "../../src/judge/types";

export interface GoldenCall {
  state: unknown;
  questions: unknown;
  answers: Record<string, JudgeAnswer>;
  latencyMs?: number;
}

export const readJudgeJson = <T>(path: string): T => JSON.parse(readFileSync(join(process.cwd(), path), "utf8")) as T;

export function judgeGolden(name: string) {
  const golden = readJudgeJson<{ calls: GoldenCall[] }>(`test/goldens/judge/${name}.json`);
  const byRequest = new Map(golden.calls.map((call) => [JSON.stringify([call.state, call.questions]), call]));
  const found: number[] = [];
  return {
    answer: (request: JudgeRequest): Record<string, JudgeAnswer> | null => {
      const call = byRequest.get(JSON.stringify([request.state, request.questions]));
      if (call && typeof call.latencyMs === "number") found.push(call.latencyMs);
      return call?.answers ?? null;
    },
    latencies: () => [...found],
  };
}
