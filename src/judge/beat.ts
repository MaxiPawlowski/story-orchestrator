import { BEAT_SAME_P, BEAT_SAME_TEXT_CHARS } from "./policy";
import { choice, choiceAnswer } from "./questions";
import type { JudgeAnswer, JudgeRequest } from "./types";

export interface BeatSide {
  message: number;
  quote: string;
  text: string;
}

export interface BeatSameInput {
  feeling: string;
  earlier: BeatSide;
  later: BeatSide;
}

export const BEAT_SAME_CRITERIA = {
  same_event:
    "Both quotes show one and the same moment: the later quote repeats, re-quotes, paraphrases or recalls the act or exchange the earlier quote shows, " +
    "or continues that very exchange with nothing new happening",
  new_event: "Something new happened: the later quote shows a different act, exchange or moment, even with the same people, the same feeling or similar words",
  unclear: "The messages do not show whether it is the same moment",
} as const;

export const BEAT_SAME_QUESTION =
  "`earlier.quote` and `later.quote` are the evidence for two changes of `feeling`, taken from chat messages `earlier.message` and `later.message`; " +
  "`text` is that message. Do both quotes show the same story event, or did something new happen between them?";

export function clipAround(text: string, quote: string, chars = BEAT_SAME_TEXT_CHARS): string {
  const clean = text.trim();
  if (clean.length <= chars) return clean;
  const at = quote ? clean.indexOf(quote.trim().slice(0, 40)) : -1;
  const start = at < 0 ? 0 : Math.max(0, Math.min(at - Math.floor((chars - quote.length) / 2), clean.length - chars));
  return `${start > 0 ? "…" : ""}${clean.slice(start, start + chars)}${start + chars < clean.length ? "…" : ""}`;
}

const side = (entry: BeatSide) => ({ message: entry.message, quote: entry.quote.trim(), text: clipAround(entry.text || entry.quote, entry.quote) });

export function buildBeatSameRequest(input: BeatSameInput): JudgeRequest {
  return {
    state: { feeling: input.feeling, earlier: side(input.earlier), later: side(input.later) },
    questions: { event: choice(BEAT_SAME_QUESTION, { ...BEAT_SAME_CRITERIA }) },
  };
}

export function readBeatSame(answers: Record<string, JudgeAnswer> | null | undefined): number | null {
  const answer = answers ? choiceAnswer(answers, "event") : null;
  if (!answer) return null;
  const p = answer.probabilities.same_event ?? (answer.choice === "same_event" ? answer.confidence : 0);
  return Number.isFinite(p) ? p : null;
}

export const beatSameHolds = (p: number | null | undefined, threshold = BEAT_SAME_P): boolean => typeof p === "number" && p >= threshold;
