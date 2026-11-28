import type { NormalizedStory, StoryEngine } from "@engine/index";
import type { BeatQuestion, BeatQuote, BeatReading } from "@engine/life/beats";
import { gameLayer } from "@engine/validate/gameLayer";
import { beatSameHolds, buildBeatSameRequest, readBeatSame } from "@judge/beat";
import { BEAT_SAME_TIMEOUT_MS } from "@judge/policy";
import type { JudgeRuntime } from "./judge";

export const beatAsks = (story: NormalizedStory | null, engine: StoryEngine, readings: readonly BeatReading[]): BeatQuestion[] =>
  (story?.life && gameLayer()?.life.beatQuestions(story, engine.stateLog, engine.pendingWrites, engine.serialize().boundary, readings)) || [];

export const feelingOf = (story: Pick<NormalizedStory, "qualityByKey">, key: string): string => (story.qualityByKey[key]?.rubric ?? key).split(", as the window shows it")[0];

export async function judgeSameEvents<T extends BeatReading>(
  judge: JudgeRuntime, story: NormalizedStory, text: (messageId: number) => string | null, asks: readonly BeatQuestion[], readings: readonly T[],
): Promise<T[]> {
  const side = (quote: BeatQuote) => ({ message: quote.messageId ?? -1, quote: quote.beat, text: (quote.messageId === null ? null : text(quote.messageId)) || quote.beat });
  const same = await Promise.all(asks.map(async (ask) => {
    const request = buildBeatSameRequest({ feeling: feelingOf(story, ask.key), earlier: side(ask.earlier), later: side(ask.later) });
    const result = await judge.ask("beatSame", request, { timeoutMs: BEAT_SAME_TIMEOUT_MS });
    return beatSameHolds(readBeatSame(result.answers)) ? ask.index : -1;
  }));
  return readings.map((reading, index) => (same.includes(index) ? { ...reading, sameEvent: true } : reading));
}
