import { median, quantile } from "@judge/stats";
import type { JudgeSelfTestReport } from "@judge/selfTest";
import type { JudgeRequest, JudgeResult } from "@judge/types";
import { buildDivergenceRequest, DIVERGENCE_COMMIT_P, DIVERGENCE_NONE, DIVERGENCE_NONE_P, DIVERGENCE_SURE_P, type DivergenceWindowLine, type ExitDescription } from "./divergence";

export interface DivergenceCase {
  id: string;
  type: string;
  player: string;
  exits: ExitDescription[];
  window: DivergenceWindowLine[];
  labels: { fit: string; commits: boolean };
}

export interface DivergenceRead {
  fit: string;
  none: number;
  commits: number | null;
}

export interface DivergenceFloors {
  singleBranchMax: number;
  offScriptCountMin: number;
  commitsMin: number;
  fitMin: number;
  p95Ms: number;
}

export const readDivergenceFit = (answers: JudgeResult["answers"]): DivergenceRead | null => {
  const fit = answers?.fit;
  const commits = answers?.commits;
  if (fit?.type !== "choice") return null;
  return { fit: fit.choice, none: fit.probabilities[DIVERGENCE_NONE] ?? (fit.choice === DIVERGENCE_NONE ? fit.confidence : 0), commits: commits?.type === "noul" ? commits.noul : null };
};

export const divergenceRequest = (entry: DivergenceCase): JudgeRequest => buildDivergenceRequest(entry.exits, entry.window, entry.player);

const actsNow = (read: DivergenceRead) => (read.commits ?? 0) >= DIVERGENCE_COMMIT_P;
const singleBranch = (read: DivergenceRead) => read.fit === DIVERGENCE_NONE && read.none >= DIVERGENCE_SURE_P && actsNow(read);
const countsToward = (read: DivergenceRead) => read.fit === DIVERGENCE_NONE && read.none >= DIVERGENCE_NONE_P && actsNow(read);
const offCommit = (entry: DivergenceCase) => entry.labels.fit === DIVERGENCE_NONE && entry.labels.commits;

export function scoreDivergence(cases: readonly DivergenceCase[], reads: ReadonlyMap<string, DivergenceRead | null>, latencies: readonly number[]) {
  const answered = cases.flatMap((entry) => {
    const read = reads.get(entry.id);
    return read ? [{ entry, read }] : [];
  });
  const rate = (hits: number, total: number) => (total ? hits / total : 0);
  const notOff = answered.filter(({ entry }) => !offCommit(entry));
  const off = answered.filter(({ entry }) => offCommit(entry));
  const onScript = answered.filter(({ entry }) => entry.labels.fit !== DIVERGENCE_NONE);
  return {
    singleBranch: rate(notOff.filter(({ read }) => singleBranch(read)).length, notOff.length),
    singleBranchCount: notOff.filter(({ read }) => singleBranch(read)).length,
    offScriptCount: rate(off.filter(({ read }) => countsToward(read)).length, off.length),
    offScriptCounted: off.filter(({ read }) => countsToward(read)).length,
    offScriptTotal: off.length,
    commits: rate(answered.filter(({ entry, read }) => actsNow(read) === entry.labels.commits).length, answered.length),
    fit: rate(answered.filter(({ entry, read }) => read.fit === entry.labels.fit).length, answered.length),
    onScriptNoneAt06: onScript.filter(({ read }) => read.none >= 0.6).length,
    onScriptTotal: onScript.length,
    unanswered: cases.length - answered.length,
    p95Ms: quantile(latencies, 0.95),
  };
}

export const divergencePasses = (score: ReturnType<typeof scoreDivergence>, floors: DivergenceFloors): boolean =>
  score.singleBranch <= floors.singleBranchMax && score.offScriptCount >= floors.offScriptCountMin && score.commits >= floors.commitsMin
  && score.fit >= floors.fitMin && (score.p95Ms ?? Infinity) <= floors.p95Ms;

export async function runDivergenceCalibration(ask: (request: JudgeRequest) => Promise<JudgeResult>, cases: DivergenceCase[]): Promise<JudgeSelfTestReport> {
  const rows = await Promise.all(cases.map(async (entry) => {
    const result = await ask(divergenceRequest(entry));
    const read = readDivergenceFit(result.answers);
    const right = read !== null && read.fit === entry.labels.fit && actsNow(read) === entry.labels.commits;
    return { id: entry.id, right, picked: read ? `${read.fit} none=${read.none.toFixed(2)} c=${(read.commits ?? -1).toFixed(2)}` : null, latencyMs: result.latencyMs,
      model: result.model, ...(result.fallback ? { fallback: result.fallback } : {}) };
  }));
  return {
    ranAt: new Date().toISOString(), model: rows.find((row) => row.model)?.model ?? null, total: rows.length, right: rows.filter((row) => row.right).length,
    p50LatencyMs: median(rows.map((row) => row.latencyMs)), rows: rows.map(({ model: _model, ...row }) => row),
  };
}
