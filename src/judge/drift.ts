import { isRecord } from "@utils/guards";
import type { JudgeAnswer, JudgeQuestion, JudgeRequest } from "./types";

export const JUDGE_DRIFT_RATE = 0.03;
export const JUDGE_DRIFT_SESSION_CAP = 24;
export const JUDGE_DRIFT_USE_CAP = 4;
export const JUDGE_DRIFT_QUEUE_LIMIT = 24;
export const JUDGE_DRIFT_REQUEST_CHARS = 32_000;

export interface JudgeDriftOffer {
  chatId: string | null;
  at: string;
  boundary: number;
  messageId: number;
  use: string;
  families?: string[];
  provider?: string;
  model: string;
  latencyMs: number;
  request: JudgeRequest;
  answers: Record<string, JudgeAnswer>;
}

export interface JudgeDriftSample {
  key: string;
  at: string;
  boundary: number;
  messageId: number;
  use: string;
  families?: string[];
  provider?: string;
  model: string;
  latencyMs: number;
  request: { state: Record<string, unknown>; questions: Record<string, JudgeQuestion> };
  answers: Record<string, JudgeAnswer>;
}

export interface JudgeDriftQueue {
  samples: JudgeDriftSample[];
  tooLarge: number;
}

export const emptyJudgeDrift = (): JudgeDriftQueue => ({ samples: [], tooLarge: 0 });

export function driftHash(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export const driftKey = (offer: Pick<JudgeDriftOffer, "chatId" | "use" | "boundary" | "messageId">, requestText: string): string =>
  `${offer.chatId ?? "-"}|${offer.use}|${String(offer.boundary)}|${String(offer.messageId)}|${driftHash(requestText).toString(16)}`;

export const driftPicked = (key: string, rate: number): boolean => rate > 0 && driftHash(key) / 0x1_0000_0000 < rate;

const isSample = (value: unknown): value is JudgeDriftSample => isRecord(value) && typeof value.key === "string" && typeof value.use === "string"
  && typeof value.at === "string" && typeof value.messageId === "number" && typeof value.model === "string"
  && isRecord(value.request) && isRecord(value.request.state) && isRecord(value.request.questions) && isRecord(value.answers);

export function sanitizeJudgeDrift(value: unknown): JudgeDriftQueue | undefined {
  if (!isRecord(value) || !Array.isArray(value.samples)) return undefined;
  const tooLarge = typeof value.tooLarge === "number" && Number.isFinite(value.tooLarge) && value.tooLarge >= 0 ? value.tooLarge : 0;
  return { samples: value.samples.filter(isSample).slice(-JUDGE_DRIFT_QUEUE_LIMIT), tooLarge };
}

export function appendJudgeDrift(queue: JudgeDriftQueue | undefined, sample: JudgeDriftSample | "too-large"): JudgeDriftQueue {
  const current = queue ?? emptyJudgeDrift();
  if (sample === "too-large") return { ...current, tooLarge: current.tooLarge + 1 };
  if (current.samples.some((entry) => entry.key === sample.key)) return current;
  return { ...current, samples: [...current.samples, sample].slice(-JUDGE_DRIFT_QUEUE_LIMIT) };
}

export const dropJudgeDriftAfter = (queue: JudgeDriftQueue, messageId: number): JudgeDriftQueue =>
  ({ ...queue, samples: queue.samples.filter((sample) => sample.messageId < messageId) });
