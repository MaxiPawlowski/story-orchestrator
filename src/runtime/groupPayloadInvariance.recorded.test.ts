import { readFileSync } from "node:fs";
import { GROUP_PAYLOAD_GOLDEN, groupPayloadSteps } from "../../test/support/groupPayloadTurn";
import { emptyLabels } from "@utils/emptyLabels";

describe("v2.7 plan 03: a scripted group turn sends the model the same bytes after the solo removal", () => {
  it("resting, drafted (own view, narrator view, a beat), withheld quiet run: byte-identical to the capture taken before the removal", async () => {
    const steps = await groupPayloadSteps();
    expect(Object.keys(steps.draftedNatalia).length).toBeGreaterThan(2);
    expect(steps).toEqual(JSON.parse(readFileSync(GROUP_PAYLOAD_GOLDEN, "utf8")));
    const blocks = Object.entries(steps as Record<string, Record<string, unknown>>)
      .flatMap(([step, values]) => Object.entries(values).map(([key, value]) => ({ step, key, value: typeof value === "string" ? value : "" })));
    expect(blocks.flatMap(({ step, key, value }) => emptyLabels(value).map((found) => `${step}/${key}:${found.line} ${found.rule} ${found.text}`))).toEqual([]);
  });
});
