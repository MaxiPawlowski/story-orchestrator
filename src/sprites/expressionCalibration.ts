import { median, quantile } from "@judge/stats";
import type { JudgeSelfTestReport } from "@judge/selfTest";
import type { JudgeAnswer, JudgeRequest, JudgeResult } from "@judge/types";
import { buildExpressionRequest, readExpressionAnswers, type ExpressionInput } from "./classify";
import type { SpriteLabel } from "./profile";

export interface ExpressionCase {
  id: string;
  speaker: string;
  cast: string[];
  passages: Array<{ text: string; who: string; face: string }>;
}

export interface ExpressionFloors {
  whoMin: number;
  faceMin: number;
  p95Ms: number;
}

export const EXPRESSION_LABELS: Record<string, string> = {
  neutral: "calm, composed, no strong feeling",
  happy: "smiling, laughing, pleased",
  sad: "downcast, tearful, grieving",
  angry: "glaring, snarling, furious",
  worried: "anxious, uneasy, afraid",
  surprised: "wide-eyed, startled, shocked",
  embarrassed: "blushing, flustered, sheepish",
  determined: "set jaw, resolute, steely focus",
};

const labels: Record<string, SpriteLabel> = Object.fromEntries(Object.entries(EXPRESSION_LABELS).map(([id, what]) => [id, { what, notFor: "", examples: [], fallback: [] }]));

export const expressionInput = (entry: ExpressionCase): ExpressionInput => ({
  speaker: entry.speaker, cast: entry.cast, labels, localMap: {}, fallbackLabel: "neutral",
  segments: entry.passages.map((passage, index) => ({ index, text: passage.text })),
});

export const asksWho = (entry: ExpressionCase): boolean => entry.cast.length > 1 || !entry.cast.includes(entry.speaker);

export function scoreExpressions(cases: readonly ExpressionCase[], answers: ReadonlyMap<string, Record<string, JudgeAnswer> | null>, latencies: readonly number[]) {
  let who = 0, whoTotal = 0, face = 0, faceTotal = 0, unanswered = 0;
  for (const entry of cases) {
    const read = answers.get(entry.id);
    if (!read) {
      unanswered += 1;
      continue;
    }
    const reads = readExpressionAnswers(read, expressionInput(entry));
    entry.passages.forEach((passage, index) => {
      if (asksWho(entry)) {
        whoTotal += 1;
        if (reads[index].who === passage.who) who += 1;
      }
      faceTotal += 1;
      if (reads[index].face === passage.face) face += 1;
    });
  }
  return { who, whoTotal, whoRate: whoTotal ? who / whoTotal : 0, face, faceTotal, faceRate: faceTotal ? face / faceTotal : 0, unanswered, p95Ms: quantile(latencies, 0.95) };
}

export async function runExpressionCalibration(ask: (request: JudgeRequest) => Promise<JudgeResult>, cases: ExpressionCase[]): Promise<JudgeSelfTestReport> {
  const rows = await Promise.all(cases.map(async (entry) => {
    const result = await ask(buildExpressionRequest(expressionInput(entry)));
    const reads = result.answers ? readExpressionAnswers(result.answers, expressionInput(entry)) : null;
    const right = reads !== null && entry.passages.every((passage, index) => reads[index].face === passage.face && (!asksWho(entry) || reads[index].who === passage.who));
    return { id: entry.id, right, picked: reads ? reads.map((read) => `${read.who}:${read.face}`).join(" ") : null, latencyMs: result.latencyMs, model: result.model,
      ...(result.fallback ? { fallback: result.fallback } : {}) };
  }));
  return {
    ranAt: new Date().toISOString(), model: rows.find((row) => row.model)?.model ?? null, total: rows.length, right: rows.filter((row) => row.right).length,
    p50LatencyMs: median(rows.map((row) => row.latencyMs)), rows: rows.map(({ model: _model, ...row }) => row),
  };
}
