import type { Quality } from "@engine/index";
import { buildTypedPlan, fitTypedPlan } from "./extraction";
import { judgeShapeIssues, judgeSizeIssues } from "./questions";

const story = { title: "Harbour", checkpointName: "The Pier", objective: "Find the boat." };
const q = (patch: Partial<Quality> & Pick<Quality, "key" | "type">): Quality => ({ source: "extractor", rubric: `What about ${patch.key}?`, ...patch });
const qualities = [q({ key: "boarded", type: "bool", read_as: "choice" }), q({ key: "mood", type: "enum", values: ["calm", "tense", "angry"], read_as: "choice" })];
const longWindow = Array.from({ length: 120 }, (_, id) => ({ id, speaker: id % 2 ? "Ana" : "Bo", text: `Line ${id}: ${"the tide rolls in and out ".repeat(60)}` }));

describe("plan 86 E3-E4: typed read budget", () => {
  it("E4 builds nothing for an empty window", () => {
    expect(buildTypedPlan(qualities, [], story)).toBeNull();
    expect(fitTypedPlan(qualities, [], story)).toBeNull();
  });

  it("E3 keeps the newest messages that fit the judge instead of losing the read", () => {
    const whole = buildTypedPlan(qualities, longWindow, story);
    expect(judgeSizeIssues(whole!.request).length + judgeShapeIssues(whole!.request).length).toBeGreaterThan(0);
    const fitted = fitTypedPlan(qualities, longWindow, story);
    expect(fitted).not.toBeNull();
    expect(fitted!.dropped).toBeGreaterThan(0);
    expect(fitted!.window.at(-1)?.id).toBe(119);
    expect(fitted!.window[0].id).toBe(fitted!.dropped);
    expect([...judgeSizeIssues(fitted!.plan.request), ...judgeShapeIssues(fitted!.plan.request)]).toEqual([]);
    const oneMore = buildTypedPlan(qualities, longWindow.slice(fitted!.dropped - 1), story);
    expect(judgeSizeIssues(oneMore!.request).length + judgeShapeIssues(oneMore!.request).length).toBeGreaterThan(0);
    expect(Object.values(fitted!.plan.messageIds)).toEqual(fitted!.window.map((message) => message.id));
  });

  it("E3 leaves a window that already fits untouched", () => {
    const short = longWindow.slice(-2);
    expect(fitTypedPlan(qualities, short, story)).toMatchObject({ dropped: 0, window: short });
  });
});
