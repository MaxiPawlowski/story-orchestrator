import { onlyOutOfCharacter } from "@extraction/chatRows";
import type { ParsedDelta, TypedJudge } from "@extraction/types";
import { TYPED_TIMEOUT_MS } from "@judge/policy";
import type { JudgeRuntime } from "./judge";

// The judged typed read shared by the cadence read (inside runSharedRead) and the
// every-boundary read. Null means "not asked": the flag is off, nothing is hinted, or no answer came.
export const createTypedJudge = (getJudge: () => JudgeRuntime | null): TypedJudge => async ({ story, state, qualities, window }) => {
  const judge = getJudge();
  const checkpoint = story.checkpointById[state.activeCheckpointId];
  if (!judge?.active("typedExtraction") || !checkpoint || !window.messages.length || onlyOutOfCharacter(window)) return null;
  const { fitTypedPlan, readTypedDeltas } = await import("@judge/extraction");
  const fitted = fitTypedPlan(qualities, window.messages.map((message) => ({ id: message.index, speaker: message.speaker, text: message.text, isUser: message.isUser })),
    { title: story.title, checkpointName: checkpoint.name, objective: checkpoint.objective }, state.blackboard.values);
  if (!fitted) return null;
  const { plan, window: messages } = fitted;
  const result = await judge.ask("typed", plan.request, { timeoutMs: TYPED_TIMEOUT_MS });
  if (!result.answers) return { deltas: [], answered: [], model: result.model, confidences: {}, ...(result.fallback ? { fallback: result.fallback } : {}) };
  const read = readTypedDeltas(result.answers, plan, qualities, messages);
  const deltas: ParsedDelta[] = read.deltas.map((delta) => ({
    delta: { q: delta.q, v: delta.v, source: "extractor" },
    evidence: delta.evidence,
    judge: delta.confidence,
    ...(delta.messageId !== undefined ? { messageId: delta.messageId } : {}),
    ...(delta.sourceChars !== undefined ? { sourceChars: delta.sourceChars } : {})
  }));
  return { deltas, answered: read.answered, model: result.model, confidences: Object.fromEntries(read.deltas.map((delta) => [delta.q, delta.confidence])) };
};
