import { buildBeatSameRequest, readBeatSame, type BeatSameInput } from "./beat";
import { BEAT_SAME_THRESHOLDS } from "./policy";
import type { JudgeSelfTestReport } from "./selfTest";
import type { JudgeRequest, JudgeResult } from "./types";
import { median } from "./stats";

export type BeatSameSplit = "dev" | "heldout";

export interface BeatSameCase {
  id: string;
  split: BeatSameSplit;
  label: "same" | "new";
  type?: string;
  input: BeatSameInput;
}

export interface BeatSameScore {
  threshold: number;
  sameCaught: number;
  sameTotal: number;
  sameRecall: number;
  newHeld: number;
  newTotal: number;
  newHeldRate: number;
  unanswered: number;
}

export interface BeatSameFloors {
  sameRecall: number;
  newHeldMax: number;
  p95Ms: number;
}

export async function runBeatSameCalibration(ask: (request: JudgeRequest) => Promise<JudgeResult>, cases: BeatSameCase[]): Promise<JudgeSelfTestReport> {
  const rows = await Promise.all(cases.map(async (entry) => {
    const result = await ask(buildBeatSameRequest(entry.input));
    const p = result.answers ? readBeatSame(result.answers) : null;
    return {
      id: entry.id, right: p !== null && (p >= 0.5) === (entry.label === "same"), picked: p === null ? null : p.toFixed(3),
      latencyMs: result.latencyMs, model: result.model, ...(result.fallback ? { fallback: result.fallback } : {}),
    };
  }));
  return {
    ranAt: new Date().toISOString(), model: rows.find((row) => row.model)?.model ?? null,
    total: rows.length, right: rows.filter((row) => row.right).length, p50LatencyMs: median(rows.map((row) => row.latencyMs)),
    rows: rows.map(({ model: _model, ...row }) => row),
  };
}

export function scoreBeatSame(cases: readonly BeatSameCase[], reads: ReadonlyMap<string, number | null>, threshold: number): BeatSameScore {
  const same = cases.filter((entry) => entry.label === "same");
  const fresh = cases.filter((entry) => entry.label === "new");
  const held = (entry: BeatSameCase) => (reads.get(entry.id) ?? -1) >= threshold;
  const sameCaught = same.filter(held).length;
  const newHeld = fresh.filter(held).length;
  return {
    threshold, sameCaught, sameTotal: same.length, sameRecall: same.length ? sameCaught / same.length : 0,
    newHeld, newTotal: fresh.length, newHeldRate: fresh.length ? newHeld / fresh.length : 0,
    unanswered: cases.filter((entry) => typeof reads.get(entry.id) !== "number").length,
  };
}

export function chooseBeatThreshold(dev: readonly BeatSameCase[], reads: ReadonlyMap<string, number | null>, newHeldMax: number): number {
  const allowed = BEAT_SAME_THRESHOLDS.map((threshold) => scoreBeatSame(dev, reads, threshold)).filter((score) => score.newHeldRate <= newHeldMax);
  if (!allowed.length) return BEAT_SAME_THRESHOLDS[BEAT_SAME_THRESHOLDS.length - 1];
  return allowed.reduce((best, score) => (score.sameRecall >= best.sameRecall ? score : best)).threshold;
}
