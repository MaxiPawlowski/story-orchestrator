import { gateLeaves, GENERATED_CHECKPOINT_PREFIX, isLivingId, isOocText, isPlayerLine, PARTY_LOCATION_KEY, type NormalizedStory } from "@engine/index";
import { DIVERGENCE_COMMIT_P, DIVERGENCE_NONE_P, DIVERGENCE_STREAK, DIVERGENCE_SURE_P } from "@judge/policy";
import { choice, choiceAnswer, noul, noulAnswer } from "@judge/questions";
import type { JudgeAnswer, JudgeRequest } from "@judge/types";
import { isRecord } from "@utils/guards";
import { clipText } from "@utils/string";
import { LIVING_BRANCH_PREFIX, LIVING_STUB_SUFFIX, type DivergenceReading, type DivergenceState } from "./types";

export { DIVERGENCE_COMMIT_P, DIVERGENCE_NONE_P, DIVERGENCE_STREAK, DIVERGENCE_SURE_P, DIVERGENCE_TIMEOUT_MS } from "@judge/policy";
export const DIVERGENCE_WINDOW = 6;
export const DIVERGENCE_NONE = "none";

export interface DivergenceStep {
  state: DivergenceState;
  diverged: boolean;
  reason: string | null;
}

export interface DivergenceAnswer {
  none: boolean;
  p: number;
  commits: number | null;
}

export interface PlayerTurn {
  id: number;
  text: string;
}

export type DivergenceSkip = "no-turn" | "same-turn" | "ooc" | "inquiry";

export const directorLeads = (story: NormalizedStory, activeId: string): boolean =>
  Boolean(story.living) && (!story.living?.authored_until || isLivingId(activeId));

export const followsPlayer = (story: NormalizedStory, activeId: string): boolean => directorLeads(story, activeId) || isBranchStub(activeId);

export function latestPlayerTurn(rows: readonly unknown[]): PlayerTurn | null {
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index];
    if (!isPlayerLine(row)) continue;
    return { id: index, text: isRecord(row) && typeof row.mes === "string" ? row.mes.trim() : "" };
  }
  return null;
}

const SENTENCE_END = /(?<=[.!?])\s+/;
const TRAILING_MARKS = /["'\u201d\u2019*_)\]\s]+$/;

export const isQuestionOnly = (text: string): boolean => {
  const sentences = text.split(SENTENCE_END).map((sentence) => sentence.replace(TRAILING_MARKS, "")).filter(Boolean);
  return sentences.length > 0 && sentences.every((sentence) => sentence.endsWith("?"));
};

export function divergenceSkip(turn: PlayerTurn | null, lastTurn: number): DivergenceSkip | null {
  if (!turn || !turn.text) return "no-turn";
  if (turn.id <= lastTurn) return "same-turn";
  if (isOocText(turn.text)) return "ooc";
  if (isQuestionOnly(turn.text)) return "inquiry";
  return null;
}

export const commitsToAction = (reading: DivergenceReading): boolean => (reading.commits ?? 0) >= DIVERGENCE_COMMIT_P;

export function stepDivergence(previous: DivergenceState, checkpointId: string, reading: DivergenceReading): DivergenceStep {
  if (previous.checkpointId === checkpointId && reading.turn <= previous.lastTurn) return { state: previous, diverged: false, reason: null };
  const fresh = previous.checkpointId === checkpointId ? previous : { ...previous, checkpointId, streak: 0 };
  const base = { ...fresh, lastBoundary: reading.boundary, lastTurn: Math.max(fresh.lastTurn, reading.turn), last: reading };
  const hold = (streak: number): DivergenceStep => ({ state: { ...base, streak }, diverged: false, reason: null });
  if (fresh.branchedFrom.includes(checkpointId)) return hold(0);
  if (!commitsToAction(reading)) return hold(fresh.streak);
  if (!reading.none || reading.p < DIVERGENCE_NONE_P) return hold(0);
  if (reading.p >= DIVERGENCE_SURE_P) return { state: { ...base, streak: 0 }, diverged: true, reason: `the player's last action fits none of this checkpoint's exits (p ${reading.p.toFixed(2)})` };
  const streak = fresh.streak + 1;
  if (streak >= DIVERGENCE_STREAK) return { state: { ...base, streak: 0 }, diverged: true, reason: `${streak} actions in a row fit none of this checkpoint's exits` };
  return hold(streak);
}

export const markBranched = (state: DivergenceState, checkpointId: string): DivergenceState =>
  ({ ...state, streak: 0, branchedFrom: [...state.branchedFrom.filter((id) => id !== checkpointId), checkpointId].slice(-32) });

export const unmarkBranched = (state: DivergenceState, checkpointIds: readonly string[]): DivergenceState =>
  ({ ...state, branchedFrom: state.branchedFrom.filter((id) => !checkpointIds.includes(id)) });

export interface ExitDescription {
  id: string;
  text: string;
}

export function exitDescriptions(story: NormalizedStory, activeId: string): ExitDescription[] {
  return (story.outgoingByCheckpoint[activeId] ?? []).map((transition, index) => {
    const rubrics = [...new Set(gateLeaves(transition.gate).map((leaf) => story.qualityByKey[leaf.q]?.rubric).filter((rubric): rubric is string => Boolean(rubric)))];
    const target = story.checkpointById[transition.to];
    const what = target ? `${target.name}: ${target.objective}` : transition.to;
    return { id: `exit_${index + 1}`, text: rubrics.length ? `${what} (opens when: ${rubrics.join("; ")})` : what };
  });
}

export interface DivergenceWindowLine {
  speaker: string;
  text: string;
  player: boolean;
}

const LINE_CHARS = 600;

export function windowLines(rows: readonly unknown[], size = DIVERGENCE_WINDOW): DivergenceWindowLine[] {
  return rows.flatMap((row) => {
    if (!isRecord(row) || row.is_system === true || typeof row.mes !== "string" || !row.mes.trim()) return [];
    return [{ speaker: typeof row.name === "string" ? row.name : "", text: clipText(row.mes.trim(), LINE_CHARS), player: row.is_user === true }];
  }).slice(-size);
}

export const windowText = (lines: readonly DivergenceWindowLine[]): string[] => lines.map((line) => `${line.speaker || (line.player ? "Player" : "Narrator")}: ${line.text}`);

export interface DivergenceScene {
  name: string;
  objective: string;
  location?: string;
}

export function divergenceScene(story: NormalizedStory, activeId: string, values: Readonly<Record<string, unknown>>): DivergenceScene | null {
  const checkpoint = story.checkpointById[activeId];
  if (!checkpoint) return null;
  const location = values[PARTY_LOCATION_KEY];
  return { name: checkpoint.name, objective: checkpoint.objective, ...(typeof location === "string" && location.trim() ? { location: location.trim() } : {}) };
}

export function buildDivergenceRequest(exits: readonly ExitDescription[], window: readonly DivergenceWindowLine[], playerName: string, here?: DivergenceScene | null): JudgeRequest {
  const criteria: Record<string, string> = Object.fromEntries(exits.map((exit) => [exit.id, exit.text]));
  criteria[DIVERGENCE_NONE] = `What ${playerName} is doing pursues none of the ways above: they went somewhere else or are doing something else`;
  return {
    state: {
      player: playerName,
      ...(here ? { current_scene: { ...here } } : {}),
      recent: window.map((line) => ({ speaker: line.speaker, player: line.player, text: line.text })),
    },
    questions: {
      fit: choice(`Read ${playerName}'s latest messages. Which of these ways forward does what ${playerName} is actually doing pursue?`, criteria),
      commits: noul(
        `Does ${playerName}'s latest message commit to an action or a direction: they go somewhere, do something, or decide something?`,
        {
          true: `${playerName} acts or decides: goes somewhere, takes something on, refuses, leaves, attacks, follows someone`,
          false: `${playerName} only asks, talks, haggles, looks around, hesitates or speaks out of character`,
        },
      ),
    },
  };
}

export function readDivergence(answers: Record<string, JudgeAnswer> | null | undefined): DivergenceAnswer | null {
  const answer = answers ? choiceAnswer(answers, "fit") : null;
  if (!answers || !answer) return null;
  const p = answer.probabilities[DIVERGENCE_NONE] ?? (answer.choice === DIVERGENCE_NONE ? answer.confidence : 0);
  return { none: answer.choice === DIVERGENCE_NONE, p, commits: noulAnswer(answers, "commits") };
}

export function branchTarget(story: NormalizedStory, activeId: string): string | null {
  if (activeId.startsWith(GENERATED_CHECKPOINT_PREFIX)) return null;
  const queue = [...(story.outgoingByCheckpoint[activeId] ?? []).map((transition) => transition.to)];
  const seen = new Set<string>([activeId]);
  while (queue.length) {
    const next = queue.shift();
    if (!next || seen.has(next)) continue;
    seen.add(next);
    if (story.checkpointById[next]?.type === "anchor") return next;
    queue.push(...(story.outgoingByCheckpoint[next] ?? []).map((transition) => transition.to));
  }
  return null;
}

export const isBranchStub = (id: string): boolean => id.startsWith(LIVING_BRANCH_PREFIX) && id.endsWith(LIVING_STUB_SUFFIX);

export const hasLiveBranch = (story: NormalizedStory, activeId: string): boolean =>
  (story.outgoingByCheckpoint[activeId] ?? []).some((transition) => isBranchStub(transition.to));

export const nextBranchId = (story: NormalizedStory): string => {
  const ids = [...story.checkpoints.map((checkpoint) => checkpoint.id), ...story.qualities.map((quality) => quality.key)];
  const numbers = ids.map((id) => new RegExp(`^${LIVING_BRANCH_PREFIX}(\\d+)_`).exec(id)?.[1]).filter(Boolean).map(Number);
  return `${LIVING_BRANCH_PREFIX}${(numbers.length ? Math.max(...numbers) : 0) + 1}`;
};
