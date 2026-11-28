import type { NormalizedStory } from "@engine/index";
import type { BeatQuestion, BeatReading } from "@engine/life/beats";
import type { JudgeRequest, JudgeResult } from "@judge/types";
import { feelingOf, judgeSameEvents } from "./beatJudge";
import type { JudgeRuntime } from "./judge";

const story = { qualityByKey: { rel_mara_player_trust: { rubric: "How much Mara feels trust toward the player, as the window shows it: from 0 (the opposite) to 4 (completely)" } } } as unknown as NormalizedStory;
const reading = (evidence: string): BeatReading => ({ delta: { q: "rel_mara_player_trust", v: 2, source: "extractor" as const }, evidence, messageId: 9 });
const ask = (index: number): BeatQuestion => ({ index, key: "rel_mara_player_trust", earlier: { beat: "Mara laughs", messageId: 3 }, later: { beat: "She grins", messageId: 9 } });
const judgeAnswering = (same: number | null, seen: JudgeRequest[] = []) => ({
  ask: async (_use: string, request: JudgeRequest): Promise<JudgeResult> => {
    seen.push(request);
    return { answers: same === null ? null : { event: { type: "choice", choice: same >= 0.5 ? "same_event" : "new_event", confidence: same, probabilities: { same_event: same, new_event: 1 - same } } },
      model: "jev-1.13.0", latencyMs: 100, stateChars: 0, questionCount: 1, cached: false, ...(same === null ? { fallback: "timeout" as const } : {}) };
  },
}) as unknown as JudgeRuntime;

describe("v3.0 67 2.1: runtime same-event verdicts", () => {
  it("names the feeling from its rubric without the scale", () => {
    expect(feelingOf(story, "rel_mara_player_trust")).toBe("How much Mara feels trust toward the player");
  });

  it("marks only the asked reading the judge read as the same event, sending both messages' text", async () => {
    const seen: JudgeRequest[] = [];
    const texts: Record<number, string> = { 3: "Mara laughs at the goat.", 9: "She grins, still thinking of the goat." };
    const out = await judgeSameEvents(judgeAnswering(0.9, seen), story, (id) => texts[id] ?? null, [ask(1)], [reading("a"), reading("She grins")]);
    expect(out.map((entry) => entry.sameEvent ?? false)).toEqual([false, true]);
    expect(seen[0].state).toMatchObject({ earlier: { message: 3, text: texts[3] }, later: { message: 9, text: texts[9] } });
  });

  it("keeps the substring-only path when the judge says new, times out or the message is gone", async () => {
    expect((await judgeSameEvents(judgeAnswering(0.6), story, () => null, [ask(0)], [reading("She grins")]))[0].sameEvent).toBeUndefined();
    expect((await judgeSameEvents(judgeAnswering(null), story, () => null, [ask(0)], [reading("She grins")]))[0].sameEvent).toBeUndefined();
  });
});
