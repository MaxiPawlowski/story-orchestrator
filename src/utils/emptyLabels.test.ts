import { emptyLabels } from "./emptyLabels";

const rules = (text: string) => emptyLabels(text).map((entry) => entry.rule);

describe("v3.0 38 H5: no empty labels in a prompt block", () => {
  it("flags an empty field before a comma, after a colon, and a label line with nothing after it", () => {
    expect(rules("- Mara (, attitude: )")).toEqual(["empty-before-comma", "empty-after-colon"]);
    expect(rules("Mood: , place: market")).toEqual(["empty-after-colon"]);
    expect(rules("Objective: .")).toEqual(["empty-after-colon"]);
    expect(rules("Present now:")).toEqual(["empty-label-line"]);
    expect(rules("- Your aim:\n\n- A line you will not cross: lying")).toEqual(["empty-label-line"]);
    expect(emptyLabels("Known:\r\nMood:\r\n")).toEqual([{ rule: "empty-label-line", line: 2, text: "Mood:" }]);
  });

  it("control: filled labels, headers over a list, clock times and bracket headers pass", () => {
    expect(rules("- Mara (calm, attitude: wary)")).toEqual([]);
    expect(rules("What you know:\n- the north road washed out")).toEqual([]);
    expect(rules("The bells ring at 12:30. Objective: reach the gate.")).toEqual([]);
    expect(rules("[Established facts \u2014 true in this story; stay consistent with them]\nThe gate is shut.")).toEqual([]);
    expect(rules("")).toEqual([]);
  });
});
